import assert from "node:assert/strict";
import test from "node:test";
import { complete, dates, Entry, initial } from "../src/model";
import { budgetPace, notices, renewals } from "../src/renewals";
import { makePlan, periodRange } from "../src/planner";
import { reconcile, undoMatch } from "../src/reconciliation";
const today = "2026-01-15";
const plan: Entry = {
  type: "bill",
  id: "plan",
  name: "Streaming",
  amount: 1299,
  repeat: "monthly",
  saved: 0,
  person: "",
  place: "",
  date: "2026-01-31",
  subscription: { state: "active", notice: 3, trial: true },
};
test("quarterly renewals retain day 31 and yearly leap dates recover", () => {
  assert.deepEqual(dates({ ...plan, repeat: "quarterly" }, "2026-10-31"), [
    "2026-01-31",
    "2026-04-30",
    "2026-07-31",
    "2026-10-31",
  ]);
  assert.equal(
    dates({ ...plan, date: "2024-02-29", repeat: "yearly" }, "2028-02-29").at(
      -1,
    ),
    "2028-02-29",
  );
  const paid = complete(plan, plan.date, []);
  assert.equal(paid.subscription?.trial, false);
  assert.equal(complete(paid, paid.date, []).date, "2026-03-31");
});
test("only active subscriptions contribute to alerts, yearly costs and each 30-day occurrence", () => {
  const d = initial();
  d.entries = [
    plan,
    { ...plan, id: "week", repeat: "weekly", amount: 100, date: today },
    {
      ...plan,
      id: "paused",
      done: true,
      subscription: { state: "paused", notice: 7 },
    },
  ];
  const r = renewals(d, today);
  assert.equal(r.yearly, 1299 * 12 + 5200);
  assert.equal(r.next30, 1299 + 500);
  assert.equal(r.upcoming.length, 6);
  assert.ok(notices(d, today).has("2026-01-28"));
  assert.ok(!notices(d, today).has("2026-01-24"));
  assert.equal(
    makePlan(d, today, periodRange(today, "month"), {}).expectedBills,
    1599,
  );
});
test("matching imported payment replaces reserve, undo restores category and trial", () => {
  const d = initial();
  d.entries = [
    plan,
    {
      ...plan,
      subscription: undefined,
      type: "budget",
      id: "cap",
      amount: 3000,
      name: "Subscriptions",
    },
  ];
  d.tx = [
    {
      id: "charge",
      account: "wallet",
      category: "Other",
      name: "Streaming",
      date: today,
      amount: -1299,
    },
  ];
  const paid = reconcile(d, today, plan, "charge");
  const p = makePlan(paid, today, periodRange(today, "month"), {});
  assert.equal(p.actualExpense, 1299);
  assert.equal(p.expectedBills, 0);
  assert.equal(renewals(paid, today).paid, 1299);
  assert.equal(budgetPace(p, today).groups[0].left, 1701);
  assert.equal(undoMatch(paid, "charge").tx[0].category, "Other");
  assert.deepEqual(undoMatch(paid, "charge").entries[0], plan);
});
test("a same-day paycheque can hide a shortfall, and pending money reduces daily limits", () => {
  const d = initial();
  d.accounts[0].balance = 1000;
  d.entries = [
    { ...plan, type: "pay", id: "pay", amount: 5000, subscription: undefined },
    plan,
    {
      ...plan,
      type: "budget",
      id: "cap",
      amount: 4000,
      name: "Subscriptions",
      subscription: undefined,
    },
  ];
  d.tx = [
    {
      id: "x",
      account: "wallet",
      category: "Subscriptions",
      name: "Game",
      date: today,
      amount: -1000,
      pending: true,
    },
  ];
  const p = makePlan(d, today, periodRange(today, "month"), {});
  assert.equal(p.projectedCash, 3701);
  assert.deepEqual(p.low, { amount: -1299, date: plan.date });
  const pace = budgetPace(p, today);
  assert.equal(pace.left, 1701);
  assert.equal(pace.groups[0].perDay, 100);
  assert.equal(
    budgetPace(makePlan(d, today, periodRange(today, "month", -1), {}), today)
      .days,
    0,
  );
});
