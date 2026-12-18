import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, download } from "../src/online";
import defaults from "../src/benefits.json";
test("updates keep complete years, preserve older data and reject invalid rates", () => {
  const rate = { date: "2026-12-17", value: 1.4449 };
  const result = normalize({ calendar: defaults, rate });
  assert.equal(result.partial, false);
  assert.deepEqual(result.reference.rate, rate);
  const newer = normalize(
    { calendar: { CCB: ["2027-01-04"], GST: ["2026-01-01", "2026-04-01"] } },
    result.reference,
  );
  assert.equal(newer.partial, true);
  assert.deepEqual(newer.reference.calendar.CCB, defaults.CCB);
  assert.deepEqual(newer.reference.rate, rate);
  assert.throws(() => normalize({ rate: { date: "2026-02-30", value: 1.4 } }));
  assert.throws(() => normalize({ calendar: { unknown: ["2026-01-01"] } }));
});
test("reference downloads never transmit household data and fail safely offline", async () => {
  const original = global.fetch;
  try {
    global.fetch = async (url, options) => {
      assert.equal(String(url).endsWith("/functions/v1/canada"), true);
      assert.deepEqual(Object.keys(options?.headers || {}), ["apikey"]);
      assert.equal(options?.body, undefined);
      return Response.json({ calendar: defaults });
    };
    const current = await download();
    global.fetch = async () => new Response(null, { status: 503 });
    await assert.rejects(download(current.reference));
    assert.deepEqual(current.reference.calendar.CPP, defaults.CPP);
  } finally {
    global.fetch = original;
  }
});
