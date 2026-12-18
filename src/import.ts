import Papa from "papaparse";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import { iso, day, Tx } from "./model";

export type ImportOptions = {
  dateOrder?: "auto" | "mdy" | "dmy";
  reverse?: boolean;
  currency?: "CAD" | "USD";
  periodEnd?: string; // Optional, only for PDF dates without a year.
  pdfBalanceColumn?: boolean;
};
type RawRow = { date: string; name: string; amount: number; fit?: string };
const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const safeDate = (value: string) => {
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value) || iso(day(value)) !== value)
    throw Error("Invalid transaction date");
  return value;
};
const padded = (n: number) => String(n).padStart(2, "0");
const monthNames = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
function parseDate(raw: string, o: ImportOptions) {
  const s = raw.trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return safeDate(m[1] + "-" + padded(+m[2]) + "-" + padded(+m[3]));
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/);
  if (m) {
    const first = +m[1], second = +m[2];
    const order = o.dateOrder && o.dateOrder !== "auto" ? o.dateOrder :
      first > 12 ? "dmy" : second > 12 ? "mdy" : null;
    if (!order) throw Error("Ambiguous date. Select the file's month/day or day/month order.");
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return safeDate(year + "-" + padded(order === "mdy" ? first : second) + "-" + padded(order === "mdy" ? second : first));
  }
  m = s.match(/^([A-Za-z]{3,9})[ .-]+(\d{1,2})(?:[ ,.-]+(\d{4}))?$/);
  if (m) {
    const month = monthNames.indexOf(m[1].slice(0,3).toLowerCase()) + 1;
    if (!month) throw Error("Unrecognized month");
    if (m[3]) return safeDate(m[3] + "-" + padded(month) + "-" + padded(+m[2]));
    if (!o.periodEnd) throw Error("Enter statement closing date for transactions without a year.");
    const end = safeDate(o.periodEnd);
    const suffix = "-" + padded(month) + "-" + padded(+m[2]);
    const year = Number(end.slice(0,4));
    const candidate = year + suffix;
    const date = safeDate(candidate > end ? (year - 1) + suffix : candidate);
    if ((day(end).getTime() - day(date).getTime()) / 86400000 > 70)
      throw Error("Transaction outside statement period; verify closing date.");
    return date;
  }
  throw Error("Unrecognized transaction date");
}
function moneyCents(raw: string) {
  let s = raw.trim().replace(/\u2212/g, "-").replace(/\u00a0/g, " ");
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1,-1).trim(); }
  if (/\s*(?:DR|CR)$/i.test(s)) {
    const dr = /DR$/i.test(s);
    if (sign < 0) throw Error("Ambiguous amount sign");
    sign = dr ? -1 : 1;
    s = s.replace(/\s*(?:DR|CR)$/i, "").trim();
  }
  s = s.replace(/^(?:CAD|USD)\s*/i, "").replace(/\s*(?:CAD|USD)$/i, "").replace(/^\$/, "").trim();
  if (/^[-+]/.test(s)) {
    if (sign < 0) throw Error("Ambiguous amount sign");
    if (s[0] === "-") sign = -1;
    s = s.slice(1).replace(/^\$/, "");
  }
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw Error("Unrecognized amount");
  const [whole, fraction = ""] = s.split(".");
  const result = sign * (Number(whole) * 100 + Number(fraction.padEnd(2,"0")));
  if (!Number.isSafeInteger(result) || Math.abs(result) > 1e12) throw Error("Amount out of range");
  return result;
}
function rowsToTransactions(rows: RawRow[], account: string, reverse = false): Tx[] {
  if (!rows.length) throw Error("No transactions found");
  if (rows.length > 10000) throw Error("Import at most 10,000 transactions at a time.");
  const counts = new Map<string, number>();
  const ids = new Map<string, string>();
  return rows.flatMap(({ date, name, amount, fit }) => {
    if (!name.trim() || name.length > 500 || !amount || !Number.isSafeInteger(amount)) throw Error("Incomplete transaction.");
    date = safeDate(date);
    name = name.trim();
    if (fit) {
      const fingerprint = JSON.stringify([date,name,amount]);
      if (ids.has(fit)) {
        if (ids.get(fit) !== fingerprint) throw Error("Conflicting duplicate transaction IDs.");
        return [];
      }
      ids.set(fit,fingerprint);
    }
    const signed = reverse ? -amount : amount;
    const key = JSON.stringify([account, fit || [date, name, signed]]);
    counts.set(key, (counts.get(key) || 0) + 1);
    return [{ id: "file-" + bytesToHex(sha256(key)) + "-" + (fit ? 1 : counts.get(key)),
      account, name, date, amount:signed, category:"" }];
  });
}
export function statement(raw: string, account: string, o: ImportOptions = {}): Tx[] {
  const rows: RawRow[] = [];
  if (/<STMTTRN>/i.test(raw)) {
    const identities = new Set(Array.from(raw.matchAll(/<ACCTID>([^<\r\n]+)/gi), x=>x[1].trim()));
    if (identities.size > 1) throw Error("Export one account at a time.");
    const currency = raw.match(/<CURDEF>\s*([A-Z]{3})/i)?.[1].toUpperCase();
    if (currency && o.currency && currency !== o.currency) throw Error("Account currency does not match file.");
    for (const block of raw.split(/<STMTTRN>/i).slice(1)) {
      const tag = (key: string) =>
        block.split(/<\/STMTTRN>/i)[0].match(new RegExp("<" + key + ">([^<\\r\\n]+)", "i"))?.[1].trim() || "";
      const date = tag("DTPOSTED");
      rows.push({date: date.slice(0,4)+"-"+date.slice(4,6)+"-"+date.slice(6,8),
        name:tag("NAME") || tag("MEMO"), amount:moneyCents(tag("TRNAMT")), fit:tag("FITID")});
    }
    return rowsToTransactions(rows,account,o.reverse);
  }
  const csv = Papa.parse<string[]>(raw.replace(/^\uFEFF/,""), { skipEmptyLines:"greedy" });
  if (csv.errors.length) throw Error("CSV could not be read. Check delimiter and quotes.");
  const header = csv.data.shift()?.map(normal) || [];
  const index = (...names:string[]) => names.map(normal).map(x=>header.indexOf(x)).find(i=>i>=0) ?? -1;
  const di = index("Transaction Date","Date","Posting Date","Posted Date","Effective Date","Date de transaction","Date d'opération");
  const ni = index("Description 1","Description","Payee","Merchant","Name","Transaction Description","Details","Libellé","Description de la transaction");
  const n2 = index("Description 2","Memo");
  const ai = index("Amount","Transaction Amount","Montant","Net Amount");
  const ca = index("CAD$","CAD Amount","Amount CAD","CAD");
  const us = index("USD$","USD Amount","Amount USD","USD");
  const debit = index("Debit","Debits","Debit Amount","Withdrawals","Withdrawal","Charges","Débit","Retrait");
  const credit = index("Credit","Credits","Credit Amount","Deposits","Deposit","Payments","Crédit","Dépôt");
  const fi = index("ID","Transaction ID","FITID","Reference Number");
  const ci = index("Currency","Devise");
  const accountCol = index("Account Number","Account No","Card Number","Card No","Account #","Card #");
  if (di < 0 || ni < 0 || (ai < 0 && ca < 0 && us < 0 && debit < 0 && credit < 0))
    throw Error("Unsupported columns. Export Date, Description and Amount, or Debit and Credit.");
  const get = (r:string[],i:number) => i < 0 ? "" : (r[i] ?? "").trim();
  if (accountCol >= 0 && new Set(csv.data.map(r=>get(r,accountCol)).filter(Boolean)).size > 1)
    throw Error("Export one bank or card account at a time.");
  const currency = o.currency || "CAD";
  const selectedCurrencyColumn = currency === "USD" ? us : ca;
  for (const row of csv.data) {
    const curr = get(row,ci).toUpperCase();
    if (curr && curr !== currency) throw Error("Account currency does not match file.");
    let amount: number;
    if (ai >= 0) amount = moneyCents(get(row,ai));
    else if (ca >= 0 || us >= 0) {
      if (!get(row,selectedCurrencyColumn)) throw Error("File contains a different currency or missing amount.");
      amount = moneyCents(get(row,selectedCurrencyColumn));
    } else {
      const d = get(row,debit), c = get(row,credit);
      const dv = d ? Math.abs(moneyCents(d)) : 0, cv = c ? Math.abs(moneyCents(c)) : 0;
      if (dv && cv) throw Error("Both debit and credit have values; split the transaction.");
      amount = cv - dv;
    }
    if (amount === 0) continue;
    const name = [get(row,ni), n2 !== ni ? get(row,n2) : ""].filter(Boolean).join(" · ");
    rows.push({date:parseDate(get(row,di),o),name,amount,fit:get(row,fi)});
  }
  // Separate debit/credit columns already express direction.
  return rowsToTransactions(rows,account, ai >= 0 || ca >= 0 || us >= 0 ? o.reverse : false);
}

// PDF text is only a candidate source: require human review of every selected row.
// Do not assume a running-balance column, or infer missing years without a closing date.
export function pdfStatement(text:string, account:string, o:ImportOptions): {rows:Tx[]; skipped:number} {
  const rows: RawRow[] = [];
  let skipped = 0;
  const dateAtStart = /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/](?:\d{4}|\d{2})|[A-Za-z]{3,9}[ .-]+\d{1,2}(?:[ ,.-]+\d{4})?)\s+/;
  const moneyAtEnd = /(?:\(\s*\$?[\d,]+\.\d{2}\s*\)|[-+]?\$?[\d,]+\.\d{2})(?:\s*(?:CR|DR))?/gi;
  for(const line of text.split(/\r?\n/)){
    let rest=line.trim(); const first=rest.match(dateAtStart);
    if(!first) continue;
    try{
      const date=parseDate(first[1],o); rest=rest.slice(first[0].length).trim();
      const posting=rest.match(dateAtStart); if(posting){ parseDate(posting[1],o); rest=rest.slice(posting[0].length).trim(); }
      const amounts=Array.from(rest.matchAll(moneyAtEnd));
      if(!amounts.length || rest.slice((amounts.at(-1)!.index ?? 0)+amounts.at(-1)![0].length).trim()) throw Error();
      // A card statement normally has one amount; any extra numeric column is
      // ambiguous unless the user explicitly chose "amount before running balance".
      if(amounts.length !== (o.pdfBalanceColumn ? 2 : 1)) throw Error();
      const choice=amounts[o.pdfBalanceColumn ? amounts.length-2 : amounts.length-1];
      const name=rest.slice(0,choice.index).trim();
      if(!name || /^(?:previous|opening|closing|new|ending|starting)\s+balance\b|^total\b|^minimum\s+payment\b|^payment\s+due\b/i.test(name)) throw Error();
      const amount=moneyCents(choice[0]);
      if(!amount) throw Error();
      rows.push({date,name,amount});
    }catch{skipped++;}
  }
  if(rows.length > 400) throw Error("Choose a shorter PDF statement.");
  return {rows:rowsToTransactions(rows,account,o.reverse),skipped};
}
