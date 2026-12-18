import { createPlaidLinkSession } from "react-native-plaid-link-sdk";
import { secret } from "./local";
import { Account, Data, Tx, merge } from "./model";
const endpoint = process.env.EXPO_PUBLIC_BANK_URL;
export const configured = !!endpoint?.startsWith("https://");
class SyncRestart extends Error {}
async function request<T>(action: string, params: object): Promise<T> {
  if (!configured) throw Error();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const r = await fetch(endpoint!, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-device": await secret("device"),
      },
      body: JSON.stringify({ action, ...params }),
      signal: controller.signal,
    });
    if (r.status === 409 && action === "sync" && (await r.json().catch(() => ({}))).code === "SYNC_RESTART") throw new SyncRestart();
    if (!r.ok) throw Error();
    return await r.json();
  } finally {
    clearTimeout(timeout);
  }
}
export const activate = (code: string) => request("activate", { code });
export const disconnect = (id: string) => request("remove", { id });
export type Link = Data["links"][number];
export async function connect(fr: boolean, old?: Link) {
  const { token, site } = await request<{ token: string; site: string }>(
    "link",
    { fr, id: old?.id },
  );
  return new Promise<Link | undefined>((resolve, reject) => {
    createPlaidLinkSession({
      token,
      onEvent: () => {},
      onExit: (r) => (r.error ? reject(Error()) : resolve(undefined)),
      onSuccess: (r) => {
        if (old) {
          resolve(old);
          return;
        }
        request<{ id: string }>("exchange", { token: r.publicToken })
          .then(({ id }) =>
            resolve({
              id,
              name:
                (site === "sandbox" ? "SANDBOX · " : "") +
                (r.metadata.institution?.name || "Plaid"),
              cursor: "",
              updated: "",
            }),
          )
          .catch(reject);
      },
    })
      .then((s) => s.open())
      .catch(reject);
  });
}
type BankTx = {
  account_id: string;
  transaction_id: string;
  pending_transaction_id?: string;
  name: string;
  date: string;
  amount: number;
  pending: boolean;
};
type Page = {
  accounts: {
    account_id: string;
    name: string;
    type: string;
    subtype: string;
    balances: { current: number | null; iso_currency_code: string };
  }[];
  added: BankTx[];
  modified: BankTx[];
  removed: { transaction_id: string }[];
  more: boolean;
  cursor: string;
};
export async function changed(link: Link) {
  const data = await request<{ changed: string }>("status", { id: link.id });
  return link.error || Date.parse(data.changed) > Date.parse(link.updated);
}
export async function sync(link: Link) {
  const started = new Date().toISOString();
  let cursor = link.cursor;
  let page!: Page;
  let records: BankTx[] = [], removed: string[] = [];
  for (let attempt = 0; ; attempt++) {
    cursor = link.cursor; records = []; removed = [];
    const seen = new Set([cursor]); let pages = 0;
    try {
      do {
        if (++pages > 100) throw Error("Bank pagination limit");
        page = await request<Page>("sync", { id: link.id, cursor });
        if (typeof page.cursor !== "string" || (page.more && seen.has(page.cursor))) throw Error("Invalid bank cursor");
        records.push(...page.added, ...page.modified);
        removed.push(...page.removed.map((t) => t.transaction_id));
        cursor = page.cursor; seen.add(cursor);
      } while (page.more);
      break;
    } catch (e) {
      if (!(e instanceof SyncRestart) || attempt >= 2) throw e;
    }
  }
  const accounts: Account[] = page.accounts
    .filter(
      (a) =>
        ["CAD", "USD"].includes(a.balances.iso_currency_code) &&
        a.balances.current != null &&
        ["credit", "depository"].includes(a.type),
    )
    .map((a) => ({
      id: a.account_id,
      name: a.name,
      bank: link.id,
      kind:
        a.type === "credit"
          ? "Card"
          : a.subtype === "savings"
            ? "Savings"
            : "Cash",
      balance:
        Math.round(a.balances.current! * 100) * (a.type === "credit" ? -1 : 1),
      usd: a.balances.iso_currency_code === "USD",
    }));
  if (!accounts.length) throw Error("No supported accounts");
  const tx: Tx[] = records
    .filter((t) => accounts.some((a) => a.id === t.account_id))
    .map((t) => ({
      id: t.transaction_id,
      previous: t.pending_transaction_id,
      account: t.account_id,
      name: t.name,
      date: t.date,
      amount: -Math.round(t.amount * 100),
      pending: t.pending,
      category: "",
    }));
  return (d: Data): Data => {
    if (!d.links.some((l) => l.id === link.id && l.cursor === link.cursor)) return d;
    return {
      ...d,
      accounts: [...d.accounts.filter((a) => a.bank !== link.id), ...accounts],
      tx: merge(d.tx, tx, removed, d.rules),
      links: d.links.map((l) =>
        l.id === link.id ? { ...l, updated: started, cursor, error: false } : l,
      ),
    };
  };
}
