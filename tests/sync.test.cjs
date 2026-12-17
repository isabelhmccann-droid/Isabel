const assert = require("node:assert/strict");
const { test } = require("node:test");
const Module = require("node:module");
const { initial, summary } = require("../src/model.ts");
test("paged bank updates commit only after success and preserve concurrent local edits", async () => {
  const original = Module._load,
    network = global.fetch;
  const endpoint = process.env.EXPO_PUBLIC_BANK_URL;
  process.env.EXPO_PUBLIC_BANK_URL = "https://bank.invalid";
  Module._load = function (name, ...rest) {
    if (name === "react-native-plaid-link-sdk") return {};
    if (name === "./local") return { secret: async () => "device" };
    return original.call(this, name, ...rest);
  };
  try {
    const { sync } = require("../src/bank.ts");
    const link = { id: "a", cursor: "original", name: "Sandbox", updated: "" };
    const data = { ...initial(), links: [link] };
    const t = {
      account_id: "bank",
      transaction_id: "food",
      date: "2026-03-02",
      name: "Groceries",
      amount: 10.25,
      pending: false,
    };
    const accounts = [
      {
        account_id: "bank",
        name: "Chequing",
        type: "depository",
        subtype: "checking",
        balances: { iso_currency_code: "CAD", current: 100 },
      },
    ];
    let fail = true, mutate = false, attempts = 0;
    global.fetch = async (url, { body, headers }) => {
      assert.equal(headers["x-device"], "device");
      const { cursor } = JSON.parse(body);
      if (cursor === "original") {
        attempts++;
        return Response.json({
          cursor: "second",
          more: true,
          added: [t],
          modified: [],
          removed: [],
          accounts: [],
        });
      }
      assert.equal(cursor, "second");
      if (mutate) { mutate = false; return Response.json({code:"SYNC_RESTART"},{status:409}); }
      if (fail) throw Error("interrupted");
      return Response.json({
        cursor: "done",
        more: false,
        accounts,
        added: [],
        modified: [{ ...t, amount: 12.25 }],
        removed: [],
      });
    };
    await assert.rejects(sync(link));
    assert.equal(data.links[0].cursor, "original");
    fail = false;
    mutate = true;
    const before = attempts;
    const apply = await sync(link);
    assert.equal(attempts-before,2);
    const withEdit = {
      ...data,
      tx: [
        {
          id: "local",
          amount: 2500,
          name: "Cash",
          date: t.date,
          account: "wallet",
          category: "Other",
        },
      ],
    };
    const result = apply(withEdit);
    assert.equal(result.links[0].cursor, "done");
    assert.equal(result.tx.length, 2);
    assert.equal(result.tx.find((x) => x.id === "food").amount, -1225);
    assert.equal(summary(result, t.date, {}).safe, 12500);
    assert.equal(apply({ ...data, links: [] }).accounts.length, 1);
    const stale = {...data,links:[{...link,cursor:"newer"}]};
    assert.equal(apply(stale),stale);
  } finally {
    Module._load = original;
    global.fetch = network;
    if (endpoint === undefined) delete process.env.EXPO_PUBLIC_BANK_URL;
    else process.env.EXPO_PUBLIC_BANK_URL = endpoint;
  }
});
