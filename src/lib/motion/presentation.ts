import { addDays } from "./range";
import type { CalendarDay, DateRange, MotionHistory, StrengthRecord, StrengthSet, StrengthSession } from "./types";

export type Period = "7" | "30" | "all";
export type ChartPoint = { id: string; date: string; value: number | null; trend: number | null; detail?: string };
export function calendarActivity(day: CalendarDay): string {
  const run = (day.runningSessions ?? 0) > 0, strength = (day.strengthSessions ?? 0) > 0;
  if (run && strength) return "Running and strength";
  if (run) return "Running";
  if (strength) return "Strength";
  if (["missing", "unavailable", "not_tracked"].includes(day.wearableCoverage) || day.strengthCoverage === "unavailable") return "Missing";
  return "No workout";
}
export function selectedRange(history: DateRange, period: Period): DateRange {
  return { start: period === "all" ? history.start : addDays(history.endExclusive, -Number(period)), endExclusive: history.endExclusive };
}
export function inRange(date: string, range: DateRange): boolean { return date >= range.start && date < range.endExclusive; }

/** Seed over full history, skip null observations, and reveal after three valid values. */
export function ema(values: (number | null)[]): (number | null)[] {
  let previous: number | null = null, count = 0;
  return values.map(value => {
    if (value === null) return null;
    previous = previous === null ? value : .5 * value + .5 * previous;
    count++;
    return count >= 3 ? previous : null;
  });
}
export function pointsWithTrend(points: Omit<ChartPoint, "trend">[]): ChartPoint[] {
  const trend = ema(points.map(p => p.value));
  return points.map((point, index) => ({ ...point, trend: trend[index] }));
}
export function comparisonKey(set: Pick<StrengthSet, "exerciseId" | "loadBasis" | "equipmentKey">): string {
  return JSON.stringify([set.exerciseId, set.loadBasis, set.equipmentKey]);
}
export function strengthProgress(records: StrengthRecord[], personalRecords: StrengthRecord[], key: string) {
  const history = records.filter(record => comparisonKey(record) === key)
    .sort((a,b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
  const first = history[0] ?? null;
  const best = personalRecords.find(record => comparisonKey(record) === key && record.metric === "heaviest") ?? null;
  return { history, first, best, changeKg: best?.loadKg != null && first?.loadKg != null ? best.loadKg - first.loadKg : null };
}
/** Same comparison groups as other lifts, ranked by lower assistance, then higher reps. */
export function assistanceProgress(sets: StrengthSet[], sessions: StrengthSession[], key: string) {
  const dates = new Map(sessions.map(session => [session.id, session]));
  const tops = new Map<string, StrengthRecord>();
  for (const set of sets) {
    if (set.loadBasis !== "assistance" || comparisonKey(set) !== key || set.kind !== "working" ||
      set.loadStatus !== "known" || set.loadKg === null || set.reps <= 0) continue;
    const session = dates.get(set.sessionId);
    if (!session) continue;
    const current = tops.get(set.sessionId);
    if (!current || set.loadKg < current.loadKg! || set.loadKg === current.loadKg && (set.reps > current.reps || set.reps === current.reps && set.position < current.position))
      tops.set(set.sessionId, { ...set, date: session.date, revision: session.revision });
  }
  const history = [...tops.values()].sort((a,b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
  const first = history[0] ?? null;
  const best = history.reduce<StrengthRecord | null>((best, record) => !best || record.loadKg! < best.loadKg! || record.loadKg === best.loadKg && record.reps > best.reps ? record : best, null);
  return { history, first, best, changeKg: best?.loadKg != null && first?.loadKg != null ? best.loadKg - first.loadKg : null };
}
export function matchingSetCount(sets: StrengthSet[], selected: StrengthRecord): number {
  return sets.filter(set => set.sessionId === selected.sessionId && comparisonKey(set) === comparisonKey(selected) &&
    set.kind === "working" && set.loadStatus === "known" && set.loadKg === selected.loadKg && set.reps === selected.reps).length;
}
export function runningSummary(history: MotionHistory, range: DateRange) {
  const source = history.wearable.data;
  const runs = source?.runs.filter(run => inRange(run.date, range)) ?? [];
  const known = runs.filter(run => run.distanceMeters !== null);
  const paired = runs.filter(run => run.distanceMeters !== null && run.distanceMeters > 0);
  const denominator = paired.reduce((sum, run) => sum + run.distanceMeters!, 0) / 1000;
  const tracked = history.calendar.filter(day => inRange(day.date, range) && day.wearableCoverage !== "not_tracked");
  return {
    distanceMeters: !source || !source.days.some(day => inRange(day.date, range)) || runs.length > 0 && !known.length ? null : known.reduce((sum, run) => sum + run.distanceMeters!, 0),
    pace: denominator > 0 ? paired.reduce((sum, run) => sum + run.elapsedSeconds, 0) / denominator : null,
    eligible: paired.length, total: runs.length,
    complete: !!source && tracked.length > 0 && tracked.every(day => day.wearableCoverage === "closed") && runs.every(run => run.distanceMeters !== null),
  };
}
export const dateLabel = (date: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
export function decimal(value: number | null, digits = 1): string { return value === null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: digits }); }
export function paceLabel(seconds: number | null): string {
  if (seconds === null) return "—";
  const rounded = Math.round(seconds); return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}
export function sleepLabel(minutes: number | null): string {
  if (minutes === null) return "—";
  const rounded = Math.round(minutes); return `${Math.floor(rounded / 60)}h ${rounded % 60}m`;
}
export function displayLoad(kg: number | null, unit: "lb" | "kg"): number | null { return kg === null ? null : unit === "lb" ? kg / .45359237 : kg; }

/** Format the instant in Detroit, including its seasonal EST/EDT abbreviation. */
export function timeLabel(timestamp: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(timestamp));
}
