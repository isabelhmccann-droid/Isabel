import Papa from "papaparse";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import { iso, day, Tx } from "./model";
export function statement(raw: string, account: string): Tx[] {
  const rows: string[][] = [];
  if (/<STMTTRN>/i.test(raw)) {
    for (const block of raw.split(/<STMTTRN>/i).slice(1)) {
      const tag = (key: string) =>
        block
          .split(/<\/STMTTRN>/i)[0]
          .match(new RegExp("<" + key + ">([^<\\r\\n]+)", "i"))?.[1]
          .trim() || "";
      const date = tag("DTPOSTED");
      rows.push([
        date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6, 8),
        tag("NAME") || tag("MEMO"),
        tag("TRNAMT"),
        tag("FITID"),
      ]);
    }
  } else {
    const csv = Papa.parse<string[]>(raw, { skipEmptyLines: "greedy" });
    if (csv.errors.length) throw Error();
    const header = csv.data.shift()?.map((s) => s.trim().toLowerCase()) || [];
    for (const row of csv.data) {
      const col = (names: string[]) =>
        row[header.findIndex((h) => names.includes(h))]?.trim();
      rows.push([
        col(["date", "transaction date"]),
        col(["name", "description", "merchant", "libellé"]),
        col(["amount", "montant"]),
        col(["id"]),
      ]);
    }
  }
  if (!rows.length) throw Error();
  const counts = new Map<string, number>();
  return rows.map(([date, name, value, fit]) => {
    const amount = Math.round(Number(value?.replace(",", ".")) * 100);
    if (
      !name ||
      !amount ||
      !Number.isSafeInteger(amount) ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      iso(day(date)) !== date
    )
      throw Error();
    const key = JSON.stringify([account, fit || [date, name, amount]]);
    counts.set(key, (counts.get(key) || 0) + 1);
    return {
      id: "file-" + bytesToHex(sha256(key)) + "-" + (fit ? 1 : counts.get(key)),
      account,
      name,
      date,
      amount,
      category: "",
    };
  });
}
