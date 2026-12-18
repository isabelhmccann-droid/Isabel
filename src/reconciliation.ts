import { complete, posted, Data, Entry, Tx } from "./model";

export function candidates(d: Data, today: string, amount: number) {
  const accounts = new Set(
    d.accounts.filter((a) => !a.usd && a.bank !== "archive").map((a) => a.id),
  );
  return d.tx.filter(
    (x) =>
      accounts.has(x.account) &&
      posted(x, today) &&
      !x.match &&
      x.category !== "Transfer" &&
      x.amount === amount,
  );
}

// Re-check the current state on submission, including after a sync or a second tap.
export function reconcile(
  d: Data,
  today: string,
  entry: Entry,
  id: string,
): Data {
  if (entry.type !== "pay" && entry.type !== "bill")
    throw Error("Unsupported settlement");
  const e = d.entries.find((a) => a.id === entry.id);
  const benefit = entry.type === "pay" && d.benefits[entry.id] === entry.amount;
  if (
    e
      ? e.done ||
        e.date !== entry.date ||
        e.amount !== entry.amount ||
        e.type !== entry.type
      : !benefit
  )
    throw Error("Stale occurrence");
  const match = entry.id + entry.date;
  if (d.tx.some((x) => x.match === match)) throw Error("Already reconciled");
  const signed = entry.type === "bill" ? -entry.amount : entry.amount;
  if (!signed || !candidates(d, today, signed).some((x) => x.id === id))
    throw Error("Invalid match");
  return {
    ...d,
    tx: d.tx.map((x) =>
      x.id === id
        ? {
            ...x,
            match,
            settlement: e,
            ...(e?.subscription
              ? { category: "Subscriptions", priorCategory: x.category }
              : {}),
          }
        : x,
    ),
    entries: d.entries.map((a) => (a === e ? complete(a, today, d.people) : a)),
  };
}

export function undoMatch(d: Data, id: string): Data {
  const tx = d.tx.find((x) => x.id === id);
  if (!tx?.match) throw Error("No match");
  const match = tx.match;
  const current = d.entries.find(
    (e) =>
      (e.type === "bill" || e.type === "pay") && e.id === match.slice(0, -10),
  );
  const original =
    tx.settlement ||
    (current ? { ...current, date: match.slice(-10), done: false } : undefined);
  let entries = d.entries;
  if (original) {
    const advanced = complete(original, original.date, d.people);
    if (
      current &&
      current.date === advanced.date &&
      !!current.done === !!advanced.done &&
      current.amount === advanced.amount &&
      current.repeat === advanced.repeat &&
      current.name === advanced.name &&
      current.person === advanced.person &&
      JSON.stringify(current.subscription) ===
        JSON.stringify(advanced.subscription)
    ) {
      entries = entries.map((e) => (e === current ? original : e));
    } else if (!current || current.done || current.date !== original.date) {
      // Never rewind other payments or overwrite a subsequently edited series.
      entries = [
        ...entries,
        {
          ...original,
          id: "reopened-" + id,
          subscription: undefined,
          done: false,
          repeat: "once",
          saved: 0,
        },
      ];
    }
  }
  return {
    ...d,
    entries,
    tx: d.tx.map((x) => {
      if (x !== tx) return x;
      const { match, settlement, priorCategory, ...rest } = x;
      return { ...rest, category: priorCategory ?? rest.category };
    }),
  };
}

const identity = (x: Tx) => JSON.stringify([x.account, x.date, x.amount]);
export function possibleDuplicate(existing: Tx[], row: Tx) {
  const key = identity(row);
  return existing.find((x) => identity(x) === key);
}

// Consume one occurrence per existing row. Repeated purchases in a single file
// remain distinct, even if overlapping exports use different identifiers.
export function importReview(existing: Tx[], rows: Tx[]) {
  const ids = new Set(existing.map((x) => x.id));
  const seen = new Set<string>();
  const fresh: Tx[] = [],
    possible: Tx[] = [];
  const remaining = rows.filter((x) => {
    if (seen.has(x.id)) return false;
    seen.add(x.id);
    return !ids.has(x.id);
  });
  const count = new Map<string, number>();
  for (const x of existing) {
    if (seen.has(x.id)) continue;
    const key = identity(x);
    count.set(key, (count.get(key) || 0) + 1);
  }
  for (const x of remaining) {
    const key = identity(x),
      n = count.get(key) || 0;
    if (n) {
      possible.push(x);
      count.set(key, n - 1);
    } else fresh.push(x);
  }
  return { fresh, possible, known: rows.length - remaining.length };
}
