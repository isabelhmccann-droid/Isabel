import { createClient } from "npm:@supabase/supabase-js@2";
import { decodeProtectedHeader, importJWK, jwtVerify } from "npm:jose@6";
import { encodeBase64, decodeBase64 } from "jsr:@std/encoding/base64";
const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw Error(k);
  return v;
};
// Validate configuration before accepting requests. Missing secrets must not crash
// the worker or silently enable live banking.
const problems: string[] = [];
const site = Deno.env.get("PLAID_ENV") ?? "";
if (!["sandbox", "production"].includes(site)) problems.push("PLAID_ENV");
if (site === "production" && Deno.env.get("BANK_LIVE_ENABLED") !== "true") problems.push("BANK_LIVE_ENABLED");
for (const name of ["PLAID_CLIENT_ID", "PLAID_SECRET"]) {
  if (!Deno.env.get(name)?.trim()) problems.push(name);
}
if ((Deno.env.get("BANK_ACTIVATION") ?? "").length < 32) problems.push("BANK_ACTIVATION");
const dbUrl = Deno.env.get("SUPABASE_URL") ?? "";
if (!dbUrl.startsWith("https://")) problems.push("SUPABASE_URL");
let serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
if (!serviceKey) {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (typeof keys.default === "string") serviceKey = keys.default;
  } catch { /* Invalid hosted key config remains unavailable. */ }
}
if (!serviceKey) problems.push("SUPABASE_SECRET_KEYS");
let bankKey: Uint8Array | undefined;
try {
  const bytes = decodeBase64(Deno.env.get("BANK_KEY") ?? "");
  if (bytes.length === 32) bankKey = bytes;
} catch { /* Invalid encryption key remains unavailable. */ }
if (!bankKey) problems.push("BANK_KEY");
const initialize = async () => ({
  db: createClient(dbUrl, serviceKey),
  key: await crypto.subtle.importKey("raw", new Uint8Array(bankKey!), "AES-GCM", false, ["encrypt", "decrypt"]),
});
const runtime = problems.length ? null : await initialize().catch(() => {
  problems.push("SERVER_INITIALIZATION");
  return null;
});
if (!runtime) console.error("Banking configuration unavailable: " + problems.join(", "));
const db = runtime?.db!;
const key = runtime?.key!;
const enc = new TextEncoder();
async function hash(s: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
async function seal(token: string, owner: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(owner) },
    key,
    enc.encode(token),
  );
  return encodeBase64(iv) + "." + encodeBase64(data);
}
async function unlock(value: string, owner: string) {
  const [iv, data] = value.split(".");
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decodeBase64(iv),
        additionalData: enc.encode(owner),
      },
      key,
      decodeBase64(data),
    ),
  );
}
async function plaid(path: string, params: object) {
  const res = await fetch("https://" + site + ".plaid.com/" + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "PLAID-CLIENT-ID": env("PLAID_CLIENT_ID"),
      "PLAID-SECRET": env("PLAID_SECRET"),
    },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    if (path === "transactions/sync" && error.error_code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION") throw new SyncMutation();
    throw Error();
  }
  return res.json();
}
class SyncMutation extends Error {}
class Limited extends Error {}
async function limit(scope: string, max: number, seconds: number) {
  const { data, error } = await db.rpc("bank_take_limit", { p_scope: scope, p_max: max, p_seconds: seconds });
  if (error || data !== true) throw new Limited();
}
const ok = (value: object) =>
  Response.json(value, { headers: { "Cache-Control": "no-store" } });
Deno.serve(async (req) => {
  try {
    // A read-only, no-store readiness response never returns secrets or bank data.
    if (!runtime) return Response.json({ status: "setup_required" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    if (req.method === "GET") return ok({ status: "ready", mode: site });
    if (req.method !== "POST") return new Response(null, { status: 405 });
    // Bound streamed input before allocating the complete request body.
    const reader = req.body?.getReader();
    if (!reader) throw Error();
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 32000) { await reader.cancel(); throw Error(); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let at = 0;
    for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
    const raw = new TextDecoder("utf-8", {fatal:true}).decode(bytes);
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw Error();
    const jwt = req.headers.get("Plaid-Verification");
    if (jwt) {
      await limit("webhooks", 120, 60);
      if (typeof input.item_id !== "string" || input.item_id.length > 200) throw Error();
      const { kid, alg } = decodeProtectedHeader(jwt);
      if (alg !== "ES256" || !kid || kid.length > 200) throw Error();
      const { key: jwk } = await plaid("webhook_verification_key/get", {
        key_id: kid,
      });
      if (jwk.expired_at) throw Error();
      const { payload } = await jwtVerify(jwt, await importJWK(jwk, alg), {
        algorithms: [alg],
        maxTokenAge: "5m",
      });
      if (typeof payload.iat !== "number" || payload.iat > Math.floor(Date.now()/1000) + 30 || payload.request_body_sha256 !== (await hash(raw))) throw Error();
      await db
        .from("bank_links")
        .update({ changed_at: new Date().toISOString() })
        .eq("item", input.item_id)
        .throwOnError();
      return ok({});
    }
    const credential = req.headers.get("x-device") || "";
    if (!/^[a-f0-9]{64}$/.test(credential)) throw Error();
    const device = await hash(credential);
    if (input.action === "activate") {
      await limit("activation", 20, 300);
      if (
        env("BANK_ACTIVATION").length < 32 ||
        input.code !== env("BANK_ACTIVATION")
      )
        throw Error();
      await db.from("bank_devices").upsert({ device }).throwOnError();
      return ok({});
    }
    await db
      .from("bank_devices")
      .select("device")
      .eq("device", device)
      .single()
      .throwOnError();
    await limit("device:" + device, 120, 60);
    if (!["link","exchange","status","remove","sync"].includes(input.action)) throw Error();
    if (["status","remove","sync"].includes(input.action) && (typeof input.id !== "string" || input.id.length > 100)) throw Error();
    if (input.action === "link" || input.action === "exchange") await limit("link:" + device, 12, 300);
    if (input.action === "exchange" && (typeof input.token !== "string" || input.token.length > 2048)) throw Error();
    if (input.action === "sync" && input.cursor !== undefined && (typeof input.cursor !== "string" || input.cursor.length > 10000)) throw Error();
    const access = async () => {
      const { data } = await db
        .from("bank_links")
        .select("sealed,item")
        .eq("id", input.id)
        .eq("device", device)
        .single()
        .throwOnError();
      return unlock(data!.sealed, device + data!.item);
    };
    if (input.action === "link") {
      const params = input.id
        ? { access_token: await access() }
        : {
            products: ["transactions"],
            webhook: env("SUPABASE_URL") + "/functions/v1/banking",
          };
      const result = await plaid("link/token/create", {
        ...params,
        client_name: "Isabel",
        user: { client_user_id: device },
        language: input.fr ? "fr" : "en",
        country_codes: ["CA"],
        android_package_name: "com.isabel.app",
      });
      return ok({ token: result.link_token, site });
    }
    if (input.action === "exchange") {
      const { access_token, item_id } = await plaid(
        "item/public_token/exchange",
        { public_token: input.token },
      );
      try {
        const { data } = await db
          .from("bank_links")
          .insert({
            device,
            item: item_id,
            sealed: await seal(access_token, device + item_id),
          })
          .select("id")
          .single()
          .throwOnError();
        return ok({ id: data!.id });
      } catch {
        await plaid("item/remove", { access_token });
        throw Error();
      }
    }
    if (input.action === "status") {
      const { data } = await db
        .from("bank_links")
        .select("changed_at")
        .eq("device", device)
        .eq("id", input.id)
        .single()
        .throwOnError();
      return ok({ changed: data!.changed_at });
    }
    const access_token = await access();
    if (input.action === "remove") {
      await plaid("item/remove", { access_token });
      await db
        .from("bank_links")
        .delete()
        .eq("device", device)
        .eq("id", input.id)
        .throwOnError();
      return ok({});
    }
    if (input.action !== "sync") throw Error();
    const result = await plaid("transactions/sync", {
      access_token,
      cursor: input.cursor || undefined,
      count: 500,
    });
    const accounts = result.has_more
      ? []
      : (await plaid("accounts/get", { access_token })).accounts;
    return ok({
      accounts,
      added: result.added,
      modified: result.modified,
      removed: result.removed,
      cursor: result.next_cursor,
      more: result.has_more,
    });
  } catch (e) {
    if (e instanceof SyncMutation) return Response.json({ code: "SYNC_RESTART" }, { status: 409, headers: {"Cache-Control":"no-store"} });
    if (e instanceof Limited) return new Response("Retry later", { status: 429, headers: {"Retry-After":"60","Cache-Control":"no-store"} });
    return new Response("Request failed", { status: 400, headers: {"Cache-Control":"no-store"} });
  }
});
