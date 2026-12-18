// Public reference information only. Never accept a user URL or a household payload.
const url = "https://www.canada.ca/en/services/benefits/calendar.html";
const bank =
  "https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1";
const programs = new Set([
  "CDB",
  "CPP",
  "OAS",
  "VDP",
  "NLDS",
  "GST",
  "CGEB",
  "CCB",
  "ACFB",
  "OTB",
  "CWB",
]);
export function parseSchedule(html: string) {
  const dates: Record<string, string[]> = {};
  for (const [, key, year, body] of html.matchAll(
    /<details\b[^>]*\bid=["']([a-z]+)-(20\d\d)["'][^>]*>([\s\S]*?)<\/details>/gi,
  )) {
    const code = key.toUpperCase();
    if (!programs.has(code)) continue;
    const rows = [
      ...body.matchAll(/<li>\s*([a-z]+)\s+(\d{1,2}),\s*(20\d\d)\s*<\/li>/gi),
    ];
    const values = rows
      .filter((m) => m[3] === year)
      .map((m) => Date.parse(m[1] + " " + m[2] + ", " + year + " UTC"))
      .filter(Number.isFinite)
      .map((t) => new Date(t).toISOString().slice(0, 10));
    if (
      !values.length ||
      new Set(values).size !== values.length ||
      values.length > 12
    )
      continue;
    if (
      ["CCB", "CPP", "OAS", "OTB", "CDB", "VDP", "NLDS"].includes(code) &&
      values.length !== 12
    )
      continue;
    dates[code] = [...(dates[code] || []), ...values].sort();
  }
  return dates;
}
async function get(source: string) {
  const response = await fetch(source, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw Error();
  return response;
}
async function read() {
  const [rate, calendar] = await Promise.allSettled([
    get(bank)
      .then((r) => r.json())
      .then((v) => {
        const row = v.observations.at(-1);
        const value = Number(row.FXUSDCAD.v);
        if (!(value > 0 && value < 10) || !/^20\d\d-\d\d-\d\d$/.test(row.d))
          throw Error();
        return { date: row.d, value };
      }),
    get(url)
      .then((r) => r.text())
      .then(parseSchedule),
  ]);
  return {
    rate: rate.status === "fulfilled" ? rate.value : null,
    calendar: calendar.status === "fulfilled" ? calendar.value : {},
  };
}
let pending: ReturnType<typeof read> | undefined;
let expires = 0;
Deno.serve(async (request) => {
  const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
  const apiKey = request.headers.get("apikey");
  if (!apiKey || !Object.values(keys).includes(apiKey))
    return new Response(null, { status: 401 });
  if (request.method !== "GET") return new Response(null, { status: 405 });
  if (!pending || Date.now() > expires) {
    pending = read();
    expires = Date.now() + 1800000;
  }
  const result = await pending;
  if (!result.rate || !Object.keys(result.calendar).length)
    expires = Math.min(expires, Date.now() + 60000);
  return Response.json(result, {
    headers: { "Cache-Control": "public, max-age=300" },
  });
});
