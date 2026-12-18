// Currency amounts are signed integer cents. Dates are local civil dates.
export const rates = {
  AB: 5,
  BC: 12,
  MB: 12,
  NB: 15,
  NL: 15,
  NS: 14,
  NT: 5,
  NU: 5,
  ON: 13,
  PE: 15,
  QC: 14.975,
  SK: 11,
  YT: 5,
};
export const kinds = [
  "Cash",
  "Savings",
  "Card",
  "Mortgage",
  "Auto",
  "Student",
  "LOC",
  "Loan",
  "TFSA",
  "RRSP",
  "RESP",
  "FHSA",
  "Investment",
] as const;
export type Account = {
  id: string;
  name: string;
  kind: string;
  balance: number;
  usd?: boolean;
  bank?: string;
  room?: number;
  contributed?: number;
  apr?: number;
  payment?: number;
};
export type Tx = {
  id: string;
  name: string;
  amount: number;
  date: string;
  category: string;
  account: string;
  pending?: boolean;
  match?: string;
  previous?: string;
};
export type Person = {
  id: string;
  name: string;
  status: string;
  until: number;
};
export type Entry = {
  id: string;
  name: string;
  type: "bill" | "pay" | "task" | "event" | "item" | "goal" | "budget";
  date: string;
  amount: number;
  repeat: string;
  person: string;
  place: string;
  done?: boolean;
  saved: number;
  rotate?: boolean;
  time?: string;
  end?: string;
};
export type Data = {
  reference?: import("./online").Reference;
  people: Person[];
  accounts: Account[];
  tx: Tx[];
  entries: Entry[];
  fr: boolean;
  province: keyof typeof rates;
  theme: string;
  calendar: string;
  owners: Record<string, string>;
  rules: Record<string, string>;
  benefits: Record<string, number>;
  fx: number;
  fxDate: string;
  lock: boolean;
  notify: boolean;
  links: {
    id: string;
    name: string;
    cursor: string;
    updated: string;
    error?: boolean;
  }[];
};
export function initial(): Data {
  return {
    people: [],
    accounts: [{ id: "wallet", name: "CAD", kind: "Cash", balance: 0 }],
    tx: [],
    entries: [],
    fr: false,
    province: "ON",
    theme: "auto",
    calendar: "",
    owners: {},
    rules: {},
    benefits: {},
    fx: 0,
    fxDate: "",
    lock: false,
    notify: false,
    links: [],
  };
}
export const iso = (d = new Date()) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((a) => String(a).padStart(2, "0"))
    .join("-");
export const day = (date: string) => new Date(date + "T12:00:00");
export function shift(date: string, n: number) {
  const d = day(date);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export function next(
  date: string,
  repeat: string,
  anchor = day(date).getDate(),
) {
  if (repeat === "twice") {
    const d = day(date),
      end = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    return d.getDate() < 15
      ? date.slice(0, 8) + "15"
      : date < end
        ? end
        : shift(end, 15);
  }
  if (repeat === "monthly") {
    const d = day(date);
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    d.setDate(
      Math.min(
        anchor,
        new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(),
      ),
    );
    return iso(d);
  }
  return shift(date, repeat === "daily" ? 1 : repeat === "weekly" ? 7 : 14);
}
export function dates(e: Entry, through: string) {
  const result: string[] = [];
  for (
    let d = e.date;
    d <= through && result.length < 5000;
    d = next(d, e.repeat, e.saved || day(e.date).getDate())
  ) {
    result.push(d);
    if (e.repeat === "once") break;
  }
  return result;
}
export function complete(e: Entry, today: string, people: Person[]) {
  if (e.repeat === "once") return { ...e, done: true };
  const anchor = e.saved || day(e.date).getDate();
  let date = next(e.date, e.repeat, anchor);
  while (e.type === "task" && date <= today)
    date = next(date, e.repeat, anchor);
  const person =
    e.rotate && people.length
      ? people[(people.findIndex((p) => p.id === e.person) + 1) % people.length]
          .id
      : e.person;
  return { ...e, date, person, saved: anchor };
}
export const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
export const debt = (kind: string) =>
  ["Card", "Mortgage", "Auto", "Student", "LOC", "Loan"].includes(kind);
export const cash = (kind: string) => ["Cash", "Savings"].includes(kind);
export function balance(a: Account, tx: Tx[]) {
  return (
    a.balance +
    (a.bank
      ? 0
      : sum(tx.filter((t) => t.account === a.id).map((t) => t.amount)))
  );
}
export function summary(
  d: Data,
  today: string,
  benefits: Record<string, string[]>,
) {
  const month = today.slice(0, 7),
    end = iso(new Date(day(today).getFullYear(), day(today).getMonth() + 1, 0));
  const accounts = d.accounts.filter((a) => !a.usd),
    ledger = d.tx.filter(
      (t) =>
        accounts.some((a) => a.id === t.account) && t.category !== "Transfer",
    );
  const total = (filter: (a: Account) => boolean) =>
    sum(
      accounts
        .filter((a) => a.bank !== "archive" && filter(a))
        .map((a) => balance(a, d.tx)),
    );
  const bills = d.entries
    .filter((e) => !e.done && e.type === "bill")
    .flatMap((e) => dates(e, end).map(() => e.amount));
  const pay = d.entries
    .filter((e) => !e.done && e.type === "pay")
    .flatMap((e) =>
      dates(e, end)
        .filter((x) => x >= today)
        .map(() => e.amount),
    );
  const benefitsDue = Object.entries(d.benefits).flatMap(
    ([k, v]) =>
      benefits[k]
        ?.filter(
          (x) => x >= today && x <= end && !d.tx.some((t) => t.match === k + x),
        )
        .map(() => v) || [],
  );
  const reserved = sum(
    d.entries.filter((e) => e.type === "goal").map((e) => e.saved),
  );
  const available = total((a) => cash(a.kind)),
    cards = sum(
      accounts
        .filter((a) => a.bank !== "archive" && a.kind === "Card")
        .map((a) => Math.max(0, -balance(a, d.tx))),
    );
  const safe = available - cards - reserved - sum(bills);
  const spend = (prefix: string, cat?: string) =>
    -sum(
      ledger
        .filter(
          (t) =>
            t.date.startsWith(prefix) &&
            t.amount < 0 &&
            (!cat || t.category === cat),
        )
        .map((t) => t.amount),
    );
  return {
    safe,
    available,
    cards,
    reserved,
    bills: sum(bills),
    forecast: safe + sum(pay) + sum(benefitsDue),
    daily: Math.floor(safe / (+end.slice(-2) - +today.slice(-2) + 1)),
    net: total(() => true),
    spend,
    ledger,
    month,
  };
}
export function mortgage(cents: number, apr: number, years: number) {
  const i = (1 + apr / 200) ** (1 / 6) - 1;
  return Math.round(
    i ? (cents * i) / (1 - (1 + i) ** (-12 * years)) : cents / (years * 12),
  );
}
export function payoff(balance: number, apr: number, payment: number) {
  const i = apr / 1200;
  return payment <= balance * i
    ? Infinity
    : Math.ceil(
        i
          ? -Math.log(1 - (balance * i) / payment) / Math.log(1 + i)
          : balance / payment,
      );
}
export function categorize(name: string, rules: Record<string, string>) {
  return (
    rules[name.toLowerCase()] ||
    (/interac|e-transfer/i.test(name)
      ? "Interac"
      : /loblaw|sobeys|metro |superstore|iga |grocery|grocer|no frills/i.test(
            name,
          )
        ? "Groceries"
        : /hydro|rogers|telus|enbridge/i.test(name)
          ? "Utilities"
          : /payment thank|credit card payment|internal transfer/i.test(name)
            ? "Transfer"
            : "Other")
  );
}
export function merge(
  tx: Tx[],
  incoming: Tx[],
  removed: string[],
  rules: Data["rules"],
) {
  const map = new Map(tx.map((t) => [t.id, t]));
  for (const t of incoming) {
    const old = map.get(t.id) || (t.previous ? map.get(t.previous) : undefined);
    if (t.previous) map.delete(t.previous);
    map.set(t.id, {
      ...t,
      category: old?.category || categorize(t.name, rules),
      match: old?.match,
    });
  }
  removed.forEach((id) => map.delete(id));
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
}

// Only suggest a pair. Equal values can describe unrelated purchases.
export function possibleTransfer(tx: Tx[], accounts: Account[]) {
  const ids = new Set(accounts.filter((a) => !a.usd).map((a) => a.id));
  const inflows = new Map<number, Tx[]>();
  for (const t of tx) {
    if (t.amount > 0 && ids.has(t.account) && !t.pending && !t.match) {
      const group = inflows.get(t.amount) || [];
      group.push(t);
      inflows.set(t.amount, group);
    }
  }
  for (const out of tx) {
    if (out.amount >= 0 || out.pending || out.match || !ids.has(out.account))
      continue;
    const incoming = inflows
      .get(-out.amount)
      ?.find(
        (t) =>
          t.account !== out.account &&
          Math.abs(+day(t.date) - +day(out.date)) <= 3.1 * 86400000 &&
          (out.category !== "Transfer" || t.category !== "Transfer") &&
          /payment|transfer|virement|paiement/i.test(out.name + " " + t.name),
      );
    if (incoming) return [out, incoming];
  }
}
export function subscriptions(d: Data, today: string) {
  const known = new Set(
    d.entries.filter((e) => e.type === "bill").map((e) => e.name.toLowerCase()),
  );
  const history = new Map<string, Tx[]>();
  const accounts = new Set(d.accounts.filter((a) => !a.usd).map((a) => a.id));
  const cutoff = shift(today, -110);
  for (const t of d.tx) {
    if (
      t.date < cutoff ||
      t.pending ||
      t.amount >= 0 ||
      t.category === "Transfer" ||
      !accounts.has(t.account) ||
      known.has(t.name.toLowerCase())
    )
      continue;
    const key = JSON.stringify([t.account, t.name.toLowerCase(), t.amount]);
    const rows = history.get(key) || [];
    rows.push(t);
    history.set(key, rows);
  }
  const suggestions: Tx[] = [];
  for (const rows of history.values()) {
    if (rows.length < 3) continue;
    const [a, b, c] = rows.sort((a, b) => b.date.localeCompare(a.date));
    const monthly = (x: Tx, y: Tx) =>
      Math.abs(+day(next(x.date, "monthly")) - +day(y.date)) < 3.1 * 86400000;
    if (monthly(c, b) && monthly(b, a) && next(a.date, "monthly") >= today)
      suggestions.push(a);
  }
  return suggestions;
}
