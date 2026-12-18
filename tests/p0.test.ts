import test from "node:test";
import assert from "node:assert/strict";
import { initial, summary, balance, complete, Entry, Tx } from "../src/model";
import { makePlan, periodRange } from "../src/planner";
import {
  candidates,
  reconcile,
  undoMatch,
  importReview,
  possibleDuplicate,
} from "../src/reconciliation";

const today = "2026-12-18";
const rent: Entry = {
  id: "rent",
  name: "Rent",
  type: "bill",
  amount: 100000,
  date: today,
  repeat: "once",
  place: "",
  person: "",
  saved: 0,
};
const coffee: Tx = {
  id: "coffee",
  date: today,
  name: "Coffee",
  amount: -500,
  account: "wallet",
  category: "Dining",
};
const payment: Tx = { ...coffee, id: "payment", name: "Rent", amount: -100000 };
function fixture() {
  const d = initial();
  d.accounts[0].balance = 200000;
  d.entries = [rent];
  d.tx = [coffee];
  return d;
}
test("a $5 coffee cannot release the $1,000 rent reserve", () => {
  const d = fixture();
  assert.equal(summary(d, today, {}).safe, 99500);
  assert.deepEqual(candidates(d, today, -rent.amount), []);
  assert.throws(() => reconcile(d, today, rent, coffee.id));
  assert.equal(summary(d, today, {}).safe, 99500);
});
test("only exact posted active CAD payments qualify, including past the first 30 rows", () => {
  const d = fixture();
  d.accounts.push(
    { id: "usd", name: "USD", balance: 0, kind: "Cash", usd: true },
    { id: "old", name: "Old", balance: 0, kind: "Cash", bank: "archive" },
  );
  d.tx = [
    ...Array.from({ length: 35 }, (_, i) => ({ ...coffee, id: String(i) })),
    payment,
  ];
  for (const patch of [
    { pending: true },
    { account: "usd" },
    { account: "old" },
    { account: "missing" },
    { category: "Transfer" },
    { amount: 100000 },
    { match: "other" },
    { date: "2026-12-19" },
  ]) {
    d.tx.push({ ...payment, ...patch, id: "invalid" + d.tx.length });
  }
  assert.deepEqual(candidates(d, today, -rent.amount), [payment]);
  const paid = reconcile(d, today, rent, payment.id);
  assert.equal(paid.tx.length, d.tx.length);
  assert.equal(paid.entries[0].done, true);
  assert.throws(() => reconcile(paid, today, rent, payment.id));
  const undone = undoMatch(paid, payment.id);
  assert.deepEqual(undone.entries, d.entries);
  assert.equal(undone.tx.find((x) => x.id === payment.id)?.match, undefined);
});
test("undoing a payment reopens just its occurrence, retaining later settlements", () => {
  const d = fixture(),
    e = { ...rent, repeat: "monthly", date: "2026-10-31" };
  d.entries = [e];
  d.tx = [payment, { ...payment, id: "second" }];
  const first = reconcile(d, today, e, payment.id);
  const second = reconcile(first, today, first.entries[0], "second");
  const undone = undoMatch(second, payment.id);
  assert.equal(
    undone.entries.find((e) => e.id === rent.id)?.date,
    "2026-12-31",
  );
  assert.ok(
    undone.entries.some(
      (e) => e.date === "2026-10-31" && e.repeat === "once" && !e.done,
    ),
  );
  assert.equal(undone.tx[1].match, "rent2026-11-30");
});
test("a pre-upgrade match can be undone without deleting the transaction", () => {
  const d = fixture();
  d.entries = [complete(rent, today, [])];
  d.tx = [{ ...coffee, match: rent.id + rent.date }];
  const result = undoMatch(d, coffee.id);
  assert.equal(summary(result, today, {}).safe, 99500);
  assert.equal(result.tx.length, 1);
});
test("duplicate review separates known IDs from overlapping statement formats and genuine repeats", () => {
  const second = { ...coffee, id: "bank-id", name: " COFFEE " };
  const extra = { ...second, id: "another" };
  assert.equal(possibleDuplicate([coffee], second)?.id, coffee.id);
  assert.deepEqual(importReview([coffee], [second, extra]), {
    fresh: [extra],
    possible: [second],
    known: 0,
  });
  assert.deepEqual(importReview([coffee], [coffee, second]), {
    fresh: [second],
    possible: [],
    known: 1,
  });
  assert.deepEqual(importReview([], [coffee, second]), {
    fresh: [coffee, second],
    possible: [],
    known: 0,
  });
  assert.equal(
    possibleDuplicate([coffee], { ...second, account: "other" }),
    undefined,
  );
});
test("cash, spending, pending and scheduled debt agree across summaries and planner", () => {
  const d = fixture();
  d.entries = [];
  d.tx = [
    { ...coffee, category: "Groceries", pending: true, amount: -3500 },
    { ...payment, category: "Groceries", date: "2026-12-28", amount: -8000 },
  ];
  const m = summary(d, today, {}),
    p = makePlan(d, today, periodRange(today, "month"), {});
  assert.equal(m.spend("2026-12", "Groceries"), 0);
  assert.equal(m.ledger.length, 0);
  assert.equal(balance(d.accounts[0], d.tx, today), 200000);
  assert.equal(m.safe, 196500);
  assert.equal(m.safe, p.cashAfterBills);
  assert.equal(m.forecast, p.projectedCash);
  d.entries = [rent];
  d.tx[0].match = rent.id + today;
  assert.equal(makePlan(d, today, p.range, {}).expectedBills, rent.amount);
  d.tx[0].amount = -rent.amount;
  assert.equal(makePlan(d, today, p.range, {}).expectedBills, 0);
  assert.equal(summary(d, today, {}).safe, 100000);
});
