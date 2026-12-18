import { createClient } from "@supabase/supabase-js";
import { privateStore, seal, unseal } from "./local";
import { projectUrl, publishable } from "./online";
import { Data } from "./model";
import { randomUUID } from "expo-crypto";

export const client = createClient(projectUrl, publishable, {
  auth: {
    detectSessionInUrl: false,
    persistSession: true,
    autoRefreshToken: true,
    storage: privateStore,
  },
});

// A reset must not open the ledger until the new password has been set.
const recovery = createClient(projectUrl, publishable, {
  auth: {
    storageKey: "family-recovery",
    detectSessionInUrl: false,
    persistSession: false,
    autoRefreshToken: false,
  },
});
export function verification(
  value: string,
  email: string,
  type: "signup" | "recovery",
) {
  const token = value.trim();
  if (/^\d{6,10}$/.test(token)) return { email, type, token };
  const url = new URL(token);
  const hash = url.searchParams.get("token");
  if (
    url.origin !== projectUrl ||
    url.pathname !== "/auth/v1/verify" ||
    url.searchParams.get("type") !== type ||
    !hash
  )
    throw Error();
  return { type, token_hash: hash };
}
export async function resetPassword(
  value: string,
  email: string,
  password: string,
) {
  const verified = await recovery.auth.verifyOtp(
    verification(value, email, "recovery"),
  );
  if (verified.error) throw verified.error;
  try {
    if (verified.data.user?.email?.toLowerCase() !== email.toLowerCase())
      throw Error();
    const result = await recovery.auth.updateUser({ password });
    if (result.error) throw result.error;
  } finally {
    await recovery.auth.signOut({ scope: "local" });
  }
}

export type Family = {
  owner: string;
  email: string;
  signOut: () => Promise<void>;
  upload: (data: Data, password: string) => Promise<boolean>;
  download: (
    password: string,
    lock: boolean,
  ) => Promise<{ data: Data; accept: () => Promise<void> }>;
};
export function household(owner: string, email: string): Family {
  const key = "vault." + owner;
  return {
    owner,
    email,
    async signOut() {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
    },
    async upload(data, password) {
      const previous = await privateStore.getItem(key);
      const revision = randomUUID();
      const ciphertext = await seal(data, password);
      if ((await client.auth.getSession()).data.session?.user.id !== owner)
        throw Error("Changed account");
      const vault = client.from("family_vault");
      // Insert only on first publish. A stale phone cannot overwrite newer changes.
      const request = previous
        ? vault
            .update({ ciphertext, revision })
            .eq("owner_id", owner)
            .eq("revision", previous)
        : vault.insert({ ciphertext, revision });
      const result = await request.select("revision").maybeSingle();
      if (result.error?.code === "23505" || (!result.error && !result.data))
        return false;
      if (result.error) throw result.error;
      await privateStore.setItem(key, revision);
      return true;
    },
    async download(password, lock) {
      const { data, error } = await client
        .from("family_vault")
        .select("revision,ciphertext")
        .eq("owner_id", owner)
        .single();
      if (error) throw error;
      return {
        data: await unseal(data.ciphertext, password, lock),
        accept: () => privateStore.setItem(key, data.revision),
      };
    },
  };
}
