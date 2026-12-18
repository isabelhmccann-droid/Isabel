const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { DatabaseSync } = require("node:sqlite");
const { initial } = require("../src/model.ts");
test("local records are separate and a legacy household can be claimed only once", async () => {
  const db = new DatabaseSync(":memory:");
  const sql = {
    execAsync: async (s) => db.exec(s),
    getFirstAsync: async (s, ...args) =>
      s === "PRAGMA cipher_version"
        ? { cipher_version: "mock" }
        : db.prepare(s).get(...args),
    runAsync: async (s, ...args) => db.prepare(s).run(...args),
    withTransactionAsync: async (fn) => {
      db.exec("BEGIN");
      try {
        await fn();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const original = Module._load;
  const mocks = {
    "expo-sqlite": { openDatabaseAsync: async () => sql },
    "expo-secure-store": { getItemAsync: async () => "abc" },
    "expo-crypto": {},
    "expo-file-system": {},
    "expo-sharing": {},
    "expo-document-picker": {},
    expo: {},
  };
  Module._load = function (name, ...args) {
    return mocks[name] ?? original.call(this, name, ...args);
  };
  try {
    const {
      load,
      save,
      claimLegacy,
      needsMigration,
      privateStore,
    } = require("../src/local.ts");
    const d = initial();
    d.accounts[0].balance = 550;
    await load("first");
    db.prepare("INSERT INTO household VALUES(1,?)").run(JSON.stringify(d));
    assert.equal(await needsMigration("first"), true);
    assert.deepEqual(await load("first"), initial());
    await claimLegacy("first");
    assert.deepEqual(await load("first"), d);
    assert.equal(await needsMigration("second"), false);
    await assert.rejects(claimLegacy("second"));
    assert.deepEqual(await load("second"), initial());
    await save({ ...initial(), fr: true }, "second");
    assert.equal((await load("first")).fr, false);
    await privateStore.setItem("session", "a".repeat(5000));
    assert.equal((await privateStore.getItem("session")).length, 5000);
    await privateStore.removeItem("session");
    assert.equal(await privateStore.getItem("session"), null);
  } finally {
    Module._load = original;
    db.close();
  }
});
test("Supabase client verifies only project links, isolates reset sessions and signs out locally", async () => {
  const { projectUrl } = require("../src/online.ts");
  const original = Module._load,
    network = global.fetch;
  const storage = new Map(),
    calls = [];
  const store = {
    getItem: async (k) => storage.get(k) ?? null,
    setItem: async (k, v) => storage.set(k, v),
    removeItem: async (k) => storage.delete(k),
  };
  Module._load = function (name, ...args) {
    if (name === "./local") return { privateStore: store };
    if (name === "expo-crypto")
      return { randomUUID: require("node:crypto").randomUUID };
    return original.call(this, name, ...args);
  };
  const user = {
    id: "one",
    email: "test@example.com",
    email_confirmed_at: new Date().toISOString(),
  };
  global.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, projectUrl);
    calls.push(url.pathname);
    if (url.pathname.endsWith("/logout"))
      return new Response(null, { status: 204 });
    if (url.pathname.endsWith("/user")) return Response.json(user);
    return Response.json({
      user,
      token_type: "bearer",
      expires_in: 3600,
      access_token: "unit",
      refresh_token: "test",
    });
  };
  let client;
  try {
    const api = require("../src/family.ts");
    client = api.client;
    const url = projectUrl + "/auth/v1/verify?token=abc&type=signup";
    assert.throws(() => api.verification(url, user.email, "recovery"));
    assert.throws(() =>
      api.verification(
        url.replace(projectUrl, "https://example.org"),
        user.email,
        "signup",
      ),
    );
    assert.deepEqual(api.verification(url, user.email, "signup"), {
      token_hash: "abc",
      type: "signup",
    });
    await api.resetPassword("123456", user.email, "a-test-password");
    assert.ok(calls.includes("/auth/v1/user"));
    assert.equal((await client.auth.getSession()).data.session, null);
    const result = await client.auth.signInWithPassword({
      email: user.email,
      password: "a-test-password",
    });
    assert.equal(result.error, null);
    assert.equal(
      (await client.auth.getSession()).data.session.user.id,
      user.id,
    );
    await api.household(user.id, user.email).signOut();
    assert.equal((await client.auth.getSession()).data.session, null);
  } finally {
    if (client) await client.auth.stopAutoRefresh();
    Module._load = original;
    global.fetch = network;
  }
});
