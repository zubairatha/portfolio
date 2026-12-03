import { test } from "node:test";
import assert from "node:assert/strict";
import { assistanceProgress, calendarActivity, comparisonKey, ema, matchingSetCount, pointsWithTrend, selectedRange, strengthProgress, timeLabel } from "../../src/lib/motion/presentation";
import type { StrengthRecord } from "../../src/lib/motion/types";
import type { CalendarDay } from "../../src/lib/motion/types";

test("calendar labels stay minimal without treating missing coverage as a workout-free day", () => {
  const day: CalendarDay = { date: "2026-11-29", wearableCoverage: "closed", runningSessions: 0, strengthSessions: 0, strengthCoverage: "log_only" };
  assert.equal(calendarActivity(day), "No workout");
  assert.equal(calendarActivity({ ...day, runningSessions: 1 }), "Running");
  assert.equal(calendarActivity({ ...day, strengthSessions: 1 }), "Strength");
  assert.equal(calendarActivity({ ...day, runningSessions: 1, strengthSessions: 1 }), "Running and strength");
  assert.equal(calendarActivity({ ...day, wearableCoverage: "missing", runningSessions: null }), "Missing");
  assert.equal(calendarActivity({ ...day, strengthCoverage: "unavailable", strengthSessions: null }), "Missing");
  assert.equal(calendarActivity({ ...day, wearableCoverage: "not_tracked", strengthSessions: 1 }), "Strength");
});

test("EMA seeds before visible range, skips nulls, preserves zero and needs three valid observations", () => {
  assert.deepEqual(ema([0, null, 2, 4, null, 8]), [null, null, null, 2.5, null, 5.25]);
  const full = pointsWithTrend([1,2,3,4,5,6].map((value,i) => ({ id: `${i}`, date: `2026-11-${21+i}`, value })));
  const week = full.filter(point => point.date >= "2026-11-24");
  assert.deepEqual(week.map(point => point.trend), full.slice(3).map(point => point.trend));
  assert.notEqual(ema([4,5,6])[0], week[0].trend);
  assert.equal(selectedRange({ start: "2024-01-01", endExclusive: "2026-11-30" }, "all").start, "2024-01-01");
});
const record = (overrides: Partial<StrengthRecord>): StrengthRecord => ({ sessionId: "first", position: 1, exerciseId: "press", reps: 8, kind: "working", loadStatus: "known", loadBasis: "per_hand", equipmentKey: "setup-a", weight: 10, unit: "kg", loadKg: 10, date: "2025-01-01", revision: 1, ...overrides });
test("strength baseline is all-time, correction-sensitive and isolated by equipment/basis/exercise", () => {
  const first = record({}), best = record({ sessionId: "best", date: "2026-11-29", loadKg: 15, weight: 15, metric: "heaviest" });
  const other = record({ equipmentKey: "setup-b", loadKg: 100, metric: "heaviest" });
  const progress = strengthProgress([best, other, first], [best,other], comparisonKey(first));
  assert.equal(progress.first?.date, "2025-01-01"); assert.equal(progress.changeKg, 5);
  assert.equal(strengthProgress([best, record({ loadKg: 7 })], [best], comparisonKey(first)).changeKg, 8);
  assert.notEqual(comparisonKey(first), comparisonKey(record({ loadBasis: "total" })));
  assert.notEqual(comparisonKey(first), comparisonKey(record({ exerciseId: "different" })));
  assert.equal(matchingSetCount([best, { ...best, position: 2 }, { ...best, kind: "warmup" }, other], best), 2);
  assert.equal(strengthProgress([record({ loadKg: 0 })], [best], comparisonKey(first)).changeKg, 15);
});

test("graph times use Detroit's seasonal timezone, independent of host timezone", () => {
  assert.equal(timeLabel("2026-01-15T17:30:00Z"), "12:30 PM EST");
  assert.equal(timeLabel("2026-07-15T16:30:00Z"), "12:30 PM EDT");
  assert.equal(timeLabel("2026-03-08T06:59:00Z"), "1:59 AM EST");
  assert.equal(timeLabel("2026-03-08T07:00:00Z"), "3:00 AM EDT");
  assert.equal(timeLabel("2026-11-01T05:30:00Z"), "1:30 AM EDT");
  assert.equal(timeLabel("2026-11-01T06:30:00Z"), "1:30 AM EST");
});


test("assistance PRs minimize load across reps within equipment, including zero and corrections", () => {
  const set = (overrides: Partial<StrengthRecord>) => record({ exerciseId: "pull-up", loadBasis: "assistance", ...overrides });
  const sessions = ["first", "second", "third"].map((id, i) => ({ id, date: `2026-11-${21+i}`, timezone: "America/Detroit", revision: 1 }));
  const first = set({ loadKg: 40 });
  const sets = [first, set({ position: 2, loadKg: 35 }), set({ sessionId: "second", loadKg: 30 }),
    set({ sessionId: "second", position: 2, loadKg: 30 }), set({ sessionId: "third", loadKg: 30 }),
    set({ sessionId: "third", position: 2, loadKg: 5, reps: 3 }),
    set({ sessionId: "third", loadKg: 0, kind: "warmup" }),
    set({ sessionId: "third", loadKg: 0, equipmentKey: "different" }),
    set({ sessionId: "third", loadKg: null, weight: null, unit: null, loadStatus: "unknown" }),
    set({ sessionId: "missing", loadKg: 0 })];
  const key = comparisonKey(first);
  const progress = assistanceProgress(sets, sessions, key);
  assert.deepEqual(progress.history.map(row => row.loadKg), [35, 30, 5]);
  assert.equal(progress.best?.sessionId, "third");
  assert.equal(progress.best?.reps, 3);
  assert.equal(progress.changeKg, -30);
  assert.equal(matchingSetCount(sets, progress.history[1]), 2);
  const tied = assistanceProgress([first, set({ sessionId: "second", loadKg: 40, reps: 10 }), set({ sessionId: "third", loadKg: 40, reps: 10 })], sessions, key);
  assert.equal(tied.best?.sessionId, "second");
  assert.equal(tied.best?.reps, 10);
  assert.equal(assistanceProgress([...sets, set({ sessionId: "third", position: 3, loadKg: 0 })], sessions, key).best?.loadKg, 0);
  const corrected = sets.filter(row => row.sessionId !== "second" && row.sessionId !== "third");
  assert.equal(assistanceProgress(corrected, sessions, key).best?.loadKg, 35);
  assert.equal(assistanceProgress([], sessions, key).changeKg, null);
});
