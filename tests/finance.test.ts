import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  summary,
  complete,
  merge,
  dates,
  mortgage,
  next,
  payoff,
  categorize,
  Entry,
  Tx,
} from "../src/model";
import { statement, pdfStatement } from "../src/import";
import benefits from "../src/benefits.json";
import holidays from "../src/holidays.json";
const bill: Entry = {
  type: "bill",
  id: "bill",
  date: "2026-01-31",
  amount: 215000,
  name: "Rent",
  repeat: "monthly",
  place: "",
  person: "a",
  saved: 0,
};
const x: Tx = {
  date: bill.date,
  account: "wallet",
  name: "rent",
  id: "1",
  category: "Housing",
  amount: -bill.amount,
};
test("available money excludes future pay, unpaid expenses, savings, card debt and USD", () => {
  const d = initial();
  d.accounts[0].balance = 685000;
  d.accounts.push(
    { id: "2", name: "MC", kind: "Card", balance: -45000 },
    { id: "3", name: "USD", kind: "Cash", balance: 90000, usd: true },
  );
  d.entries = [
    bill,
    { ...bill, type: "goal", saved: 80000 },
    { ...bill, type: "pay", amount: 100000 },
  ];
  const result = summary(d, bill.date, {});
  assert.equal(result.safe, 345000);
  assert.equal(result.forecast, 445000);
  d.entries[0] = complete(bill, bill.date, []);
  d.tx = [x];
  assert.equal(summary(d, bill.date, {}).safe, result.safe);
});
test("month end and leap years retain the original payment day", () => {
  assert.deepEqual(dates(bill, "2026-03-31"), [
    "2026-01-31",
    "2026-02-28",
    "2026-03-31",
  ]);
  assert.equal(next("2028-01-31", "monthly"), "2028-02-29");
  assert.equal(next("2026-02-15", "twice"), "2026-02-28");
  assert.equal(next("2026-02-28", "twice"), "2026-03-15");
});
test("missed chores advance once and rotate", () => {
  const e = complete(
    { ...bill, type: "task", repeat: "weekly", rotate: true },
    "2026-03-01",
    ["a", "b"].map((id) => ({ id, name: id, status: "", until: 0 })),
  );
  assert.equal(e.date, "2026-03-07");
  assert.equal(e.person, "b");
});
test("pending replacements preserve matching and manual categories and are idempotent", () => {
  const incoming = [{ ...x, id: "2", previous: "1", category: "" }];
  const first = merge(
    [{ ...x, match: "rent", pending: true }],
    incoming,
    ["1"],
    {},
  );
  assert.equal(first.length, 1);
  assert.equal(first[0].match, "rent");
  assert.equal(first[0].category, "Housing");
  assert.deepEqual(merge(first, incoming, ["1"], {}), first);
  assert.equal(merge(first, [], ["2"], {}).length, 0);
});
test("transfers ignored, Interac flagged, repeated statement files deduplicated", () => {
  const csv =
    "Date,Description,Amount\n2026-03-01,Interac,-10.50\n2026-03-01,Interac,-10.50\n2026-03-01,Credit card payment,-100";
  const d = initial();
  const rows = statement(csv, "wallet");
  d.tx = merge(merge([], rows, [], {}), rows, [], {});
  assert.equal(d.tx.length, 3);
  assert.equal(summary(d, bill.date, {}).spend("2026"), 2100);
  assert.equal(categorize("Interac", {}), "Interac");
  assert.throws(() =>
    statement("Date,Description,Amount\n2026-02-30,Late,10", "wallet"),
  );
});
test("OFX and QFX FITID parsing", () => {
  const raw =
    "<STMTTRN><DTPOSTED>20261201120000<NAME>Store<TRNAMT>-2.50<FITID>42</STMTTRN>";
  assert.equal(statement(raw, "a")[0].amount, -250);
  assert.notEqual(statement(raw, "a")[0].id, statement(raw, "b")[0].id);
});
test("semiannual Canadian mortgage and amortization", () => {
  assert.equal(mortgage(30000000, 0, 25), 100000);
  assert.equal(mortgage(30000000, 5, 25), 174481);
  assert.equal(payoff(120000, 0, 10000), 12);
  assert.equal(payoff(120000, 12, 100), Infinity);
});
test("benefits are opt-in, reconciled once and holidays cover all jurisdictions", () => {
  const d = initial();
  d.benefits.CCB = 5500;
  assert.equal(summary(d, "2026-02-01", benefits).forecast, 5500);
  d.tx = [
    {
      ...x,
      date: benefits.CCB[1],
      amount: 5500,
      match: "CCB" + benefits.CCB[1],
    },
  ];
  assert.equal(summary(d, "2026-02-20", benefits).forecast, 5500);
  assert.equal(Object.keys(holidays).length, 13);
});
import { subscriptions, possibleTransfer } from "../src/model";
test("suggest a subscription only after three monthly charges and suppress existing bills", () => {
  const d = initial();
  d.tx = ["01", "02", "03"].map((month) => ({
    ...x,
    id: month,
    date: "2026-" + month + "-01",
  }));
  assert.equal(subscriptions(d, "2026-03-12").length, 1);
  d.entries = [bill];
  assert.deepEqual(subscriptions(d, "2026-03-12"), []);
});
test("transfer suggestions require a second account, same amount and an appropriate description", () => {
  const d = initial();
  d.accounts.push({ ...d.accounts[0], id: "other" });
  const credit = {
    ...x,
    id: "2",
    amount: -x.amount,
    name: "Credit card payment",
  };
  assert.equal(possibleTransfer([x, credit], d.accounts), undefined);
  assert.equal(
    possibleTransfer([x, { ...credit, account: "other" }], d.accounts)?.length,
    2,
  );
  assert.equal(
    possibleTransfer(
      [x, { ...credit, account: "other", amount: 1 }],
      d.accounts,
    ),
    undefined,
  );
});
test("archived and synced snapshots do not double count imported transactions", () => {
  const d = initial();
  d.accounts.push({
    name: "Archived",
    id: "a",
    bank: "archive",
    kind: "Cash",
    balance: 90000,
  });
  d.accounts[0].bank = "live";
  d.accounts[0].balance = 25000;
  d.tx = [x];
  assert.equal(summary(d, bill.date, {}).safe, 25000);
});

test("Canadian bank-style exports: RBC columns, credit card amounts and split debits", () => {
  const rbc = 'Account Type,Account Number,Transaction Date,Description 1,Description 2,CAD$,USD$\nChequing,fixture,12/03/2026,Payroll,Employer,"1,200.50",\nChequing,fixture,12/04/2026,Grocer,City,-25.75,';
  const rows=statement(rbc,"rbc",{dateOrder:"mdy",currency:"CAD"});
  assert.deepEqual(rows.map(x=>[x.date,x.amount,x.name]),[
    ["2026-12-03",120050,"Payroll · Employer"],
    ["2026-12-04",-2575,"Grocer · City"]
  ]);
  assert.throws(()=>statement(rbc,"rbc",{dateOrder:"mdy",currency:"USD"}));
  assert.throws(()=>statement(rbc.replace("Chequing,fixture,12/04","Chequing,other,12/04"),"rbc",{dateOrder:"mdy"}));
  const credit = 'Transaction Date,Posted Date,Description,Debit,Credit\n12/03/2026,12/04/2026,Store,31.25,\n12/05/2026,12/05/2026,Payment,,50.00';
  assert.deepEqual(statement(credit,"capital",{dateOrder:"mdy"}).map(x=>x.amount),[-3125,5000]);
  const card='Date,Description,Amount\n2026-12-03,Store,10.20\n2026-12-04,Payment,-20';
  assert.deepEqual(statement(card,"pc",{reverse:true}).map(x=>x.amount),[-1020,2000]);
  assert.throws(()=>statement("Date,Description,Amount\n01/02/2026,Store,-10","rbc"));
  assert.throws(()=>statement("Date,Description,Amount\n2026-12-01,Store,NaN","rbc"));
  assert.throws(()=>statement("Date,Description,Debit,Credit\n2026-12-01,Store,10,20","rbc"));
});
test("statement candidate parser requires a consistent explicit PDF layout and closing date", () => {
  const sample = "Dec 28 Dec 29 Grocery $32.15\nJan 2 Jan 3 Payment ($70.00)\nJan 5 Total $200.00\nJan 6 Ambiguous 20.00 55.00";
  const result=pdfStatement(sample,"pc",{periodEnd:"2027-01-08",reverse:true});
  assert.deepEqual(result.rows.map(x=>[x.date,x.amount]),[["2026-12-28",-3215],["2027-01-02",7000]]);
  assert.equal(result.skipped,2);
  assert.throws(()=>pdfStatement(sample,"pc",{}));
  const balance=pdfStatement("2026-12-04 Store -10.50 100.00","rbc",{pdfBalanceColumn:true});
  assert.equal(balance.rows[0].amount,-1050);
  assert.throws(()=>pdfStatement("2026-12-04 Store -10.50 100.00","rbc",{}));
});
