import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRange, todayInDetroit } from "../../src/lib/motion/range";
import { normalizeWearable } from "../../src/lib/motion/normalize";
import { assembleMotion, sourceResult } from "../../src/lib/motion/assemble";
import { authorizeMotion } from "../../src/lib/motion/auth";
import type { SourceResult, StrengthData, WearableData } from "../../src/lib/motion/types";

const now = new Date("2026-11-29T23:00:00Z");
const range = { start: "2026-11-20", endExclusive: "2026-11-30" };
const unavailable = { status: "unavailable", readAt: null, data: null } as const;
const fresh = <T>(data: T): SourceResult<T> => ({ status: "fresh", readAt: now.toISOString(), data });
const emptyStrength: StrengthData = { historyStart: null, exercises: [], sessions: [], sets: [], topSets: [], personalRecords: [] };
function rawDay() {
  return { date: "2026-11-29", dayStatus: "provisional", observedAt: now.toISOString(), cutoffAt: now.toISOString(),
    sleepMinutes: null, sleepProcessing: "pending", restingHeartRateBpm: "0", hrvMilliseconds: null,
    sleepAvailability: "retrieved", rhrAvailability: "retrieved", hrvAvailability: "valid_empty", exerciseAvailability: "retrieved" };
}
function run(id: string, distance: unknown, minutes: number, hour: number) {
  const startAt = `2026-11-29T${String(hour).padStart(2,"0")}:00:00Z`;
  return { id, date: "2026-11-29", startAt, endAt: new Date(Date.parse(startAt) + minutes * 60_000).toISOString(),
    distanceMillimeters: distance, activeDuration: `${minutes * 60 - 60}s` };
}

test("civil ranges reject invalid dates, duplicates, unbounded history and future days; DST uses calendar dates", () => {
  assert.equal(todayInDetroit(new Date("2026-11-30T02:00:00Z")), "2026-11-29");
  assert.equal(parseRange(new URLSearchParams(), now).start, "2026-10-31");
  for (const query of ["start=2026-02-30", "start=2020-01-01", "start=2026-11-29&start=2026-11-28", "endExclusive=2026-12-01", "start=2026-11-30&endExclusive=2026-11-30", "foo=bar"]) {
    assert.throws(() => parseRange(new URLSearchParams(query), now));
  }
  assert.deepEqual(parseRange(new URLSearchParams("start=2026-03-07&endExclusive=2026-03-10"), now), { start: "2026-03-07", endExclusive: "2026-03-10" });
});

test("wearable preserves null, measured zero, pending sleep, multiple runs and millimeter units", () => {
  const data = normalizeWearable({ days: [rawDay()], runs: [run("a", 5_000_000, 30, 10), run("b", "2000000", 16, 12)] });
  assert.equal(data.days[0].sleepMinutes.value, null);
  assert.equal(data.days[0].sleepProcessing, "pending");
  assert.equal(data.days[0].restingHeartRateBpm.value, 0);
  assert.equal(data.days[0].hrvMilliseconds.state, "empty");
  assert.equal(data.runs[0].distanceMeters, 5000);
  assert.equal(data.runs[0].elapsedPaceSecondsPerKm, 360);
  const snapshot = assembleMotion(range, fresh(data), fresh({ ...emptyStrength, sessions: [
    { id: "lift-a", date: "2026-11-29", timezone: "America/Detroit", revision: 1 },
    { id: "lift-b", date: "2026-11-29", timezone: "America/Detroit", revision: 2 },
  ] }));
  assert.equal(snapshot.running.knownDistanceMeters, 7000);
  assert.equal(snapshot.running.elapsedPaceSecondsPerKm, 2760 / 7);
  assert.equal(snapshot.calendar.at(-1)?.runningSessions, 2);
  assert.equal(snapshot.calendar.at(-1)?.strengthSessions, 2);
  assert.equal(snapshot.calendar[0].wearableCoverage, "not_tracked");
  assert.equal(snapshot.calendar[1].wearableCoverage, "missing");
  assert.equal(snapshot.running.distanceComplete, false);
});

test("missing run distance is excluded from pace and marks distance incomplete; malformed inputs fail", () => {
  const data = normalizeWearable({ days: [rawDay()], runs: [run("a", null, 30, 10), run("b", 2_000_000, 16, 12)] });
  const snapshot = assembleMotion(range, fresh(data), unavailable);
  assert.equal(snapshot.running.knownDistanceMeters, 2000);
  assert.equal(snapshot.running.paceSessionCount, 1);
  assert.equal(snapshot.running.elapsedPaceSecondsPerKm, 480);
  assert.equal(snapshot.running.distanceComplete, false);
  assert.equal(snapshot.calendar.at(-1)?.strengthSessions, null);
  assert.throws(() => normalizeWearable({ days: [], runs: [run("a", "NaN", 30, 10)] }));
  assert.throws(() => normalizeWearable({ days: [], runs: [{ ...run("a", 1, 30, 10), endAt: "invalid" }] }));
  assert.throws(() => normalizeWearable({ days: Array(367).fill(rawDay()), runs: [] }));
});

test("source errors remain independent; stale cache ages cannot become fresh or live forever", () => {
  const rejected = sourceResult<WearableData>({ status: "rejected", reason: new Error("private credential") }, 300, +now);
  const snapshot = assembleMotion(range, rejected, fresh(emptyStrength));
  assert.equal(snapshot.wearable.status, "unavailable");
  assert.equal(snapshot.strength.status, "fresh");
  assert.equal(snapshot.running.knownDistanceMeters, null);
  assert.ok(!JSON.stringify(snapshot).includes("credential"));
  for (const [age, expected] of [[30_000, "fresh"], [300_000, "stale"], [86_400_001, "unavailable"]] as const) {
    assert.equal(sourceResult({ status: "fulfilled", value: { readAt: new Date(+now - age).toISOString(), data: {} } }, 300, +now).status, expected);
  }
  assert.equal(assembleMotion(range, fresh({ historyStart: null, days: [], runs: [] }), unavailable).running.knownDistanceMeters, null);
});

test("administrative invalidation access fails closed without a strong token and accepts only exact bearer credentials", () => {
  const previous = process.env.MOTION_READ_TOKEN;
  try {
    delete process.env.MOTION_READ_TOKEN;
    assert.equal(authorizeMotion(null), "unconfigured");
    process.env.MOTION_READ_TOKEN = "short";
    assert.equal(authorizeMotion("Bearer short"), "unconfigured");
    process.env.MOTION_READ_TOKEN = "synthetic-token-012345678901234567890123456789";
    assert.equal(authorizeMotion(null), "unauthorized");
    assert.equal(authorizeMotion("Bearer wrong"), "unauthorized");
    assert.equal(authorizeMotion(`Bearer ${process.env.MOTION_READ_TOKEN}`), "authorized");
  } finally {
    if (previous === undefined) delete process.env.MOTION_READ_TOKEN; else process.env.MOTION_READ_TOKEN = previous;
  }
});
