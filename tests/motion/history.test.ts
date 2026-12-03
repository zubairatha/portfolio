import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../src/lib/motion/range";
import { collectHistory, historyRange, MAX_HISTORY_WINDOWS } from "../../src/lib/motion/history";
import type { StrengthData, WearableData } from "../../src/lib/motion/types";

const emptyStrength = (first: string | null): StrengthData => ({ historyStart: first, exercises: [], sessions: [], sets: [], topSets: [], personalRecords: [] });
test("all history walks contiguous <=366-day windows, keeps oldest read freshness and sorts unique sessions", async () => {
  const end = "2026-11-30", first = addDays(end, -740), calls: [string,string][] = [];
  const result = await collectHistory(async (start, end) => {
    calls.push([start,end]);
    return { readAt: calls.length === 1 ? "2026-11-29T20:00:00Z" : "2026-11-29T19:59:00Z", data: { ...emptyStrength(first), sessions: [
      { id: `session-${start}`, date: start < first ? first : start, timezone: "America/Detroit", revision: 1 },
    ] } };
  }, end, "strength");
  assert.equal(calls.length, 3);
  assert.equal(calls[0][0], calls[1][1]); assert.equal(calls[1][0], calls[2][1]);
  assert.ok(calls.every(([start,end]) => (Date.parse(end) - Date.parse(start)) / 86_400_000 <= 366));
  assert.equal(result.data.sessions[0].date, first);
  assert.equal(result.readAt, "2026-11-29T19:59:00Z");
  assert.equal(historyRange(null, result.data, end).start, first);
});
test("history never silently truncates dense, excessively old, overlapping or failed collections", async () => {
  await assert.rejects(collectHistory(async () => ({ readAt: "2026-11-29T20:00:00Z", data: { ...emptyStrength(null), sessions: Array(100001).fill({ id: "dense" }) } }), "2026-11-30", "strength"), /HISTORY_ROW_LIMIT/);
  let calls = 0;
  await assert.rejects(collectHistory(async () => { calls++; return { readAt: "2026-11-29T20:00:00Z", data: emptyStrength("1900-01-01") }; }, "2026-11-30", "strength"), /HISTORY_WINDOW_LIMIT/);
  assert.equal(calls, MAX_HISTORY_WINDOWS);
  await assert.rejects(collectHistory(async () => ({ readAt: "2026-11-29T20:00:00Z", data: { ...emptyStrength("2024-01-01"), sessions: [{ id: "duplicate", date: "2024-01-01", timezone: "America/Detroit", revision: 1 }] } }), "2026-11-30", "strength"), /HISTORY_OVERLAP/);
  await assert.rejects(collectHistory(async () => { throw new Error("SOURCE_UNAVAILABLE"); }, "2026-11-30", "strength"));
});
test("wearable discovery respects the acquisition boundary and successful empty history", async () => {
  let calls = 0;
  const result = await collectHistory<WearableData>(async () => { calls++; return { readAt: "2026-11-29T20:00:00Z", data: { historyStart: "2026-11-21", days: [], runs: [] } }; }, "2026-11-30", "wearable");
  assert.equal(calls, 1); assert.deepEqual(result.data.runs, []);
  const empty = await collectHistory(async () => ({ readAt: "2026-11-29T20:00:00Z", data: emptyStrength(null) }), "2026-11-30", "strength");
  assert.equal(empty.data.historyStart, null);
});
