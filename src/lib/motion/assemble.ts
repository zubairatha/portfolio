import { rangeDates, WEARABLE_START } from "./range";
import type { DateRange, MotionSnapshot, SourceResult, StrengthData, WearableData } from "./types";

export function sourceResult<T>(result: PromiseSettledResult<{ readAt: string; data: T }>, ttl: number, now: number): SourceResult<T> {
  if (result.status === "rejected") return { status: "unavailable", readAt: null, data: null };
  const age = now - Date.parse(result.value.readAt);
  // Bound stale disclosure. Do not present arbitrarily old cache entries as usable.
  if (!Number.isFinite(age) || age < -60_000 || age > 86_400_000) return { status: "unavailable", readAt: null, data: null };
  return { status: age >= ttl * 1000 ? "stale" : "fresh", ...result.value };
}

export function assembleMotion(range: DateRange, wearable: SourceResult<WearableData>, strength: SourceResult<StrengthData>): MotionSnapshot {
  const wearableDays = new Map(wearable.data?.days.map(day => [day.date, day]));
  const runCounts = new Map<string, number>(), liftCounts = new Map<string, number>();
  for (const run of wearable.data?.runs ?? []) runCounts.set(run.date, (runCounts.get(run.date) ?? 0) + 1);
  for (const session of strength.data?.sessions ?? []) liftCounts.set(session.date, (liftCounts.get(session.date) ?? 0) + 1);
  const calendar = rangeDates(range).map(date => {
    const day = wearableDays.get(date);
    return { date,
      wearableCoverage: date < WEARABLE_START ? "not_tracked" as const : wearable.status === "unavailable" ? "unavailable" as const : day?.dayStatus ?? "missing" as const,
      runningSessions: day ? runCounts.get(date) ?? 0 : null,
      strengthSessions: strength.data ? liftCounts.get(date) ?? 0 : null,
      strengthCoverage: strength.data ? "log_only" as const : "unavailable" as const,
    };
  });
  const runs = wearable.data?.runs ?? [];
  const distanceRuns = runs.filter(run => run.distanceMeters !== null);
  const paired = runs.filter(run => run.distanceMeters !== null && run.distanceMeters > 0);
  const distance = paired.reduce((sum, run) => sum + run.distanceMeters!, 0);
  const coveredDays = calendar.filter(day => day.date >= WEARABLE_START);
  const distanceComplete = wearable.data !== null && coveredDays.length > 0 && runs.every(run => run.distanceMeters !== null) &&
    coveredDays.every(day => day.wearableCoverage === "closed");
  return { version: 1, range, timezone: "America/Detroit", wearable, strength, calendar,
    running: {
      knownDistanceMeters: wearable.data === null || !wearable.data.days.length || (!distanceRuns.length && runs.length > 0) ? null : distanceRuns.reduce((sum, run) => sum + run.distanceMeters!, 0),
      distanceComplete,
      elapsedPaceSecondsPerKm: distance > 0 ? paired.reduce((sum, run) => sum + run.elapsedSeconds, 0) / (distance / 1000) : null,
      paceSessionCount: paired.length, sessionCount: wearable.data === null ? null : runs.length,
    },
  };
}
