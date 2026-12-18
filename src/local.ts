import { openDatabaseAsync } from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import { getRandomBytes } from "expo-crypto";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { pbkdf2Async } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes";
import { fromByteArray, toByteArray } from "base64-js";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { getDocumentAsync } from "expo-document-picker";
import { requireNativeModule } from "expo";
import { Data, initial } from "./model";
export async function secret(name: string) {
  const value = await SecureStore.getItemAsync(name);
  if (value) return value;
  const fresh = bytesToHex(getRandomBytes(32));
  await SecureStore.setItemAsync(name, fresh);
  return fresh;
}
async function open() {
  const db = await openDatabaseAsync("isabel.db");
  await db.execAsync("PRAGMA key = \"x'" + (await secret("dbkey")) + "'\";");
  if (!(await db.getFirstAsync("PRAGMA cipher_version")))
    throw Error("SQLCipher unavailable");
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS household(id INTEGER PRIMARY KEY, data TEXT NOT NULL)",
  );
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS family_data(owner TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS private_store(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  return db;
}
const ready = open();
// Auth tokens can exceed a native keychain item's size limit. Store them inside SQLCipher.
export const privateStore = {
  async getItem(key: string) {
    return (
      (
        await (
          await ready
        ).getFirstAsync<{ value: string }>(
          "SELECT value FROM private_store WHERE key=?",
          key,
        )
      )?.value ?? null
    );
  },
  async setItem(key: string, value: string) {
    await (
      await ready
    ).runAsync("INSERT OR REPLACE INTO private_store VALUES (?,?)", key, value);
  },
  async removeItem(key: string) {
    await (await ready).runAsync("DELETE FROM private_store WHERE key=?", key);
  },
};
export async function needsMigration(owner: string) {
  return !!(await (
    await ready
  ).getFirstAsync(
    "SELECT 1 FROM household WHERE id=1 AND NOT EXISTS (SELECT 1 FROM family_data WHERE owner=?)",
    owner,
  ));
}
// Called only after explicit consent and device verification. Never expose the
// pre-account household to whichever unrelated email signs in next.
export async function claimLegacy(owner: string) {
  const tx = await ready;
  await tx.withTransactionAsync(async () => {
    const result = await tx.runAsync(
      "INSERT INTO family_data(owner,data) SELECT ?,data FROM household WHERE id=1",
      owner,
    );
    if (result.changes !== 1) throw Error();
    await tx.runAsync("DELETE FROM household WHERE id=1");
  });
}
let writing = Promise.resolve();
export async function load(owner: string) {
  await writing;
  const row = await (
    await ready
  ).getFirstAsync<{ data: string }>(
    "SELECT data FROM family_data WHERE owner=?",
    owner,
  );
  return row ? (JSON.parse(row.data) as Data) : initial();
}
export function save(data: Data, owner: string) {
  const result = writing.then(async () => {
    await (
      await ready
    ).runAsync(
      "INSERT OR REPLACE INTO family_data VALUES (?,?)",
      owner,
      JSON.stringify(data),
    );
  });
  writing = result.catch(() => {});
  return result;
}
async function pickBackup() {
  const r = await getDocumentAsync({ copyToCacheDirectory: true });
  if (r.canceled) return;
  const file = new File(r.assets[0].uri);
  try {
    return await file.text();
  } finally {
    if (file.uri.startsWith(Paths.cache.uri)) file.delete();
  }
}
// Read a bank export or text-based PDF entirely on this phone. Never send
// statement files to Supabase, OCR services or a third-party server.
export async function pickStatement(): Promise<
  { text: string; pdf: boolean } | undefined
> {
  const r = await getDocumentAsync({ copyToCacheDirectory: true });
  if (r.canceled) return;
  const asset = r.assets[0],
    file = new File(asset.uri);
  try {
    if (file.size > 10000000) throw Error("Select a file smaller than 10 MB.");
    const pdf =
      asset.mimeType === "application/pdf" || /\.pdf$/i.test(asset.name);
    if (pdf) {
      let native: { extract(uri: string): Promise<string> };
      try {
        native = requireNativeModule("IsabelStatement");
      } catch {
        throw Error(
          "PDF import requires an updated Android app. Export CSV, OFX or QFX instead.",
        );
      }
      const text = await native.extract(file.uri);
      if (!text.trim())
        throw Error(
          "This PDF has no selectable text. Export transactions or use a text-based statement.",
        );
      return { text, pdf };
    }
    if (!/\.(csv|ofx|qfx|qbo|txt)$/i.test(asset.name))
      throw Error("Select a CSV, OFX, QFX, QBO or PDF statement.");
    return { text: await file.text(), pdf };
  } finally {
    if (file.uri.startsWith(Paths.cache.uri)) file.delete();
  }
}
async function cipher(password: string, salt: Uint8Array, nonce: Uint8Array) {
  if (password.length < 12) throw Error();
  return gcm(
    await pbkdf2Async(sha256, password, salt, { c: 600000, dkLen: 32 }),
    nonce,
  );
}
export async function seal(d: Data, password: string) {
  const salt = getRandomBytes(16),
    iv = getRandomBytes(12);
  const plain = {
    ...d,
    links: [],
    calendar: "",
    accounts: d.accounts.map((a) => (a.bank ? { ...a, bank: "archive" } : a)),
  };
  const bytes = (await cipher(password, salt, iv)).encrypt(
    utf8ToBytes(JSON.stringify(plain)),
  );
  return JSON.stringify([salt, iv, bytes].map(fromByteArray));
}
export async function backup(d: Data, password: string) {
  const envelope = await seal(d, password);
  const file = new File(Paths.cache, "Isabel.backup");
  file.create({ overwrite: true });
  try {
    file.write(envelope);
    await shareAsync(file.uri);
  } finally {
    if (file.uri.startsWith(Paths.cache.uri)) file.delete();
  }
}
export async function restore(password: string, currentLock: boolean) {
  const text = await pickBackup();
  if (!text) return;
  return unseal(text, password, currentLock);
}
export async function unseal(
  text: string,
  password: string,
  currentLock: boolean,
) {
  const envelope = JSON.parse(text);
  if (
    !Array.isArray(envelope) ||
    envelope.length !== 3 ||
    envelope.some((s) => typeof s !== "string")
  )
    throw Error("Invalid backup");
  const [salt, iv, bytes] = envelope.map(toByteArray);
  if (salt.length !== 16 || iv.length !== 12 || bytes.length < 16)
    throw Error("Invalid backup");
  const data: Data = JSON.parse(
    new TextDecoder().decode((await cipher(password, salt, iv)).decrypt(bytes)),
  );
  if (
    !Array.isArray(data.accounts) ||
    !Array.isArray(data.people) ||
    !Array.isArray(data.entries) ||
    !Array.isArray(data.tx) ||
    !Array.isArray(data.links) ||
    typeof data.lock !== "boolean" ||
    !data.accounts.some((a) => a.id === "wallet") ||
    data.tx.some(
      (x) =>
        !Number.isSafeInteger(x.amount) || typeof x.date !== "string" || !x.id,
    ) ||
    data.links.length
  )
    throw Error();
  return { ...data, notify: false, lock: currentLock || data.lock };
}
