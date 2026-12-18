import base from "./benefits.json";
import { day, iso } from "./model";

// This is the public client key, never a service-role or banking credential.
export const publishable = "sb_publishable_pV7FIcVKaw7MOwCLtnO8xg_ISmaJJyn";
export const projectUrl = "https://rkjkbatoxxpuitqxlkjd.supabase.co";
const service = projectUrl + "/functions/v1/canada";
export type Reference = {
  rate?: { date: string; value: number };
  calendar: Record<string, string[]>;
  checked: number;
};
function dateOk(s: unknown): s is string {
  return (
    typeof s === "string" && /^20\d\d-\d\d-\d\d$/.test(s) && iso(day(s)) === s
  );
}
export function normalize(raw: unknown, prior?: Reference) {
  if (!raw || typeof raw !== "object") throw Error("Empty update");
  const data = raw as Partial<Reference>;
  const calendar = { ...base, ...prior?.calendar } as Record<string, string[]>;
  let received = 0;
  for (const key of Object.keys(base)) {
    const rows = data.calendar?.[key];
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 100 ||
      !rows.every(dateOk) ||
      new Set(rows).size !== rows.length
    )
      continue;
    for (const year of new Set(rows.map((x) => x.slice(0, 4)))) {
      const batch = rows.filter((x) => x.startsWith(year));
      const previous = calendar[key].filter((x) => x.startsWith(year));
      if (previous.length > batch.length) continue;
      calendar[key] = [
        ...calendar[key].filter((x) => !x.startsWith(year)),
        ...batch,
      ].sort();
      received++;
    }
  }
  const rate = data.rate;
  const validRate =
    rate &&
    dateOk(rate.date) &&
    Number.isFinite(rate.value) &&
    rate.value > 0 &&
    rate.value < 10;
  if (!received && !validRate) throw Error("Updates unavailable");
  return {
    reference: {
      calendar,
      rate:
        validRate && (!prior?.rate || rate.date >= prior.rate.date)
          ? rate
          : prior?.rate,
      checked: Date.now(),
    },
    partial: !received || !validRate,
  };
}
export async function download(prior?: Reference) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(service, {
      headers: { apikey: publishable },
      signal: controller.signal,
    });
    if (!response.ok) throw Error("Server unavailable");
    return normalize(await response.json(), prior);
  } finally {
    clearTimeout(timer);
  }
}
