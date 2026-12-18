// Exercise the deployed handler's request boundary with a local Supabase/Plaid double.
import { strict as assert } from "node:assert";
import { SignJWT, generateKeyPair, exportJWK } from "npm:jose@6";
import { createHash } from "node:crypto";
Deno.test(
  "banking: activation, ownership, token sealing, updates, signature and revocation",
  async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const code = "a".repeat(40),
      a = "1".repeat(64),
      b = "2".repeat(64);
    for (const [k, v] of Object.entries({
      BANK_ACTIVATION: code,
      BANK_KEY: btoa("k".repeat(32)),
      PLAID_CLIENT_ID: "client",
      PLAID_SECRET: "client-secret",
      PLAID_ENV: "sandbox",
      SUPABASE_URL: "https://db.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "service",
    }))
      Deno.env.set(k, v);
    const devices = new Set<string>();
    let rejectRate = false, mutation = false;
    let link: Record<string, string> | undefined;
    const productionFetch = globalThis.fetch;
    const handler = Deno.serve;
    let serve!: (req: Request) => Promise<Response>;
    Object.assign(Deno, { serve: (fn: typeof serve) => (serve = fn) });
    const fake = async (request: RequestInfo | URL, opts?: RequestInit) => {
      const r = new Request(request, opts),
        u = new URL(r.url),
        p = u.pathname,
        body = await r.text(),
        x = body ? JSON.parse(body) : {};
      const ok = Response.json;
      if (u.host === "sandbox.plaid.com") {
        if (p === "/link/token/create") {
          assert.deepEqual(x.country_codes, ["CA"]);
          return ok({ link_token: "link" });
        }
        if (p === "/item/public_token/exchange")
          return ok({ access_token: "bank-access-token", item_id: "item" });
        if (p === "/webhook_verification_key/get")
          return ok({ key: await exportJWK(publicKey) });
        assert.equal(x.access_token, "bank-access-token");
        if (p === "/transactions/sync" && mutation) return Response.json({error_code:"TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION"}, {status:400});
        if (p === "/transactions/sync")
          return ok({
            added: [],
            modified: [],
            removed: [],
            next_cursor: "cursor",
            has_more: false,
          });
        if (p === "/accounts/get") return ok({ accounts: [] });
        if (p === "/item/remove") return ok({});
      }
      assert.equal(u.host, "db.invalid");
      if (p.endsWith("/rpc/bank_take_limit")) return ok(!rejectRate);
      const owner = u.searchParams.get("device")?.slice(3);
      if (p.endsWith("/bank_devices")) {
        if (r.method === "POST") {
          devices.add(x.device);
          return new Response(null, { status: 201 });
        }
        return devices.has(owner!)
          ? ok({ device: owner })
          : new Response("Denied", { status: 403 });
      }
      if (p.endsWith("/bank_links")) {
        if (r.method === "POST") {
          link = x;
          return ok({ id: "id" });
        }
        if (r.method === "PATCH") {
          Object.assign(link!, x);
          return new Response(null, { status: 204 });
        }
        if (owner !== link?.device)
          return new Response("Denied", { status: 403 });
        if (r.method === "DELETE") {
          link = undefined;
          return new Response(null, { status: 204 });
        }
        return ok(link);
      }
      throw Error("Unexpected URL");
    };
    Object.assign(globalThis, { fetch: fake });
    try {
      await import("../supabase/functions/banking/index.ts");
      const call = (action: string, device = a, params = {}) =>
        serve(
          new Request("https://app.invalid", {
            method: "POST",
            headers: { "x-device": device },
            body: JSON.stringify({
              action,
              id: action === "link" ? undefined : "id",
              ...params,
            }),
          }),
        );
      const ready = await serve(new Request("https://app.invalid"));
      assert.equal(ready.status, 200);
      assert.deepEqual(await ready.json(), { status: "ready", mode: "sandbox" });
      assert.equal((await call("link")).status, 400);
      for (const device of [a, b])
        assert.equal((await call("activate", device, { code })).status, 200);
      assert.equal((await (await call("link")).json()).token, "link");
      assert.equal(
        (await call("exchange", a, { token: "public" })).status,
        200,
      );
      assert.ok(link?.sealed && !link.sealed.includes("bank-access-token"));
      assert.equal((await call("sync", b)).status, 400);
      rejectRate = true;
      assert.equal((await call("sync")).status, 429);
      rejectRate = false;
      mutation = true;
      const restart = await call("sync");
      assert.equal(restart.status,409);
      assert.equal((await restart.json()).code,"SYNC_RESTART");
      mutation = false;
      assert.equal((await call("sync",a,{cursor:{bad:true}})).status,400);
      assert.equal((await serve(new Request("https://app.invalid",{method:"POST",body:"x".repeat(32001)}))).status,400);
      assert.equal((await (await call("sync")).json()).cursor, "cursor");
      const body = JSON.stringify({ item_id: "item" });
      const token = await new SignJWT({
        request_body_sha256: createHash("sha256").update(body).digest("hex"),
      })
        .setProtectedHeader({ alg: "ES256", kid: "id" })
        .setIssuedAt()
        .sign(privateKey);
      const hook = (value: string) =>
        serve(
          new Request("https://app.invalid", {
            method: "POST",
            headers: { "Plaid-Verification": token },
            body: value,
          }),
        );
      assert.equal((await hook(body + " ")).status, 400);
      assert.equal((await hook(body)).status, 200);
      assert.ok(link?.changed_at);
      assert.equal((await call("remove")).status, 200);
      assert.equal(link, undefined);
    } finally {
      Object.assign(Deno, { serve: handler });
      Object.assign(globalThis, { fetch: productionFetch });
    }
  },
);

Deno.test("banking: missing key fails closed without crashing", async () => {
  const prior = Deno.env.get("BANK_KEY");
  const handler = Deno.serve;
  let serve!: (req: Request) => Promise<Response>;
  Deno.env.delete("BANK_KEY");
  Object.assign(Deno, { serve: (fn: typeof serve) => (serve = fn) });
  try {
    await import("../supabase/functions/banking/index.ts?missing-config");
    const response = await serve(new Request("https://app.invalid"));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: "setup_required" });
    assert.equal((await serve(new Request("https://app.invalid", {
      method: "POST", body: JSON.stringify({action:"activate",code:"test"})
    }))).status, 503);
  } finally {
    Object.assign(Deno, { serve: handler });
    if (prior !== undefined) Deno.env.set("BANK_KEY", prior);
  }
});
