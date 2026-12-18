const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { initial } = require("../src/model.ts");
test("encrypted backup round trip over 10 MB, lock retention and tamper rejection", async () => {
  const original = Module._load;
  let payload = "";
  class File {
    uri = "cache/copy";
    create() {}
    delete() {}
    write(s) {
      payload = s;
    }
    get size() {
      return Buffer.byteLength(payload);
    }
    async text() {
      return payload;
    }
  }
  const mocks = {
    "expo-sqlite": {
      openDatabaseAsync: async () => ({
        execAsync: async () => {},
        getFirstAsync: async () => ({}),
      }),
    },
    "expo-secure-store": { getItemAsync: async () => "123" },
    "expo-crypto": { getRandomBytes: require("node:crypto").randomBytes },
    "expo-file-system": { File, Paths: { cache: { uri: "cache/" } } },
    "expo-sharing": { shareAsync: async () => {} },
    "expo-document-picker": {
      getDocumentAsync: async () => ({ assets: [{ uri: "cache/copy" }] }),
    },
    expo: {},
  };
  Module._load = function (name, ...rest) {
    return mocks[name] ?? original.call(this, name, ...rest);
  };
  try {
    const { backup, restore } = require("../src/local.ts");
    const data = initial(),
      pass = "a-long-test-secret";
    data.lock = true;
    data.tx = Array.from({ length: 15000 }, (_, n) => ({
      id: String(n),
      account: "wallet",
      date: "2026-01-01",
      amount: -500,
      name: "A".repeat(470),
      category: "Other",
    }));
    await backup(data, pass);
    assert.ok(payload.length > 10000000);
    const result = await restore(pass, false);
    assert.equal(result.tx.length, 15000);
    assert.equal(result.tx[14999].id, "14999");
    assert.equal(result.lock, true);
    await backup(initial(), pass);
    assert.equal((await restore(pass, true)).lock, true);
    await assert.rejects(restore("incorrect passphrase", false));
    const envelope = JSON.parse(payload);
    envelope[2] = (envelope[2][0] === "A" ? "B" : "A") + envelope[2].slice(1);
    payload = JSON.stringify(envelope);
    await assert.rejects(restore(pass, false));
  } finally {
    Module._load = original;
  }
});
