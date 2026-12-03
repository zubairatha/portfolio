import { civilDate } from "./range";
import type { Availability, Metric, Run, WearableData } from "./types";

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_SOURCE_DATA");
  return value as Record<string, unknown>;
}
export function array(value: unknown, max = 10_000): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error("INVALID_SOURCE_DATA");
  return value;
}
export function text(value: unknown): string {
  if (typeof value !== "string" || !value.length || value.length > 2000) throw new Error("INVALID_SOURCE_DATA");
  return value;
}
export function numberOrNull(value: unknown): number | null {
  if (value == null) return null;
  if ((typeof value !== "number" && typeof value !== "string") ||
      (typeof value === "string" && !/^\d+(\.\d+)?$/.test(value))) throw new Error("INVALID_SOURCE_DATA");
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0 || result > Number.MAX_SAFE_INTEGER) throw new Error("INVALID_SOURCE_DATA");
  return result;
}
export function integer(value: unknown): number {
  const result = numberOrNull(value);
  if (result === null || !Number.isSafeInteger(result) || result < 1) throw new Error("INVALID_SOURCE_DATA");
  return result;
}
export function oneOf<const T extends string>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) throw new Error("INVALID_SOURCE_DATA");
  return value as T;
}
export function instant(value: unknown): string {
  const result = text(value);
  if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(result) || !Number.isFinite(Date.parse(result))) throw new Error("INVALID_SOURCE_DATA");
  return new Date(result).toISOString();
}
function availability(value: unknown): Availability {
  return oneOf(value, ["retrieved", "valid_empty"]);
}
function metric(value: unknown, status: unknown): Metric {
  const parsed = numberOrNull(value);
  return { value: parsed, state: parsed !== null ? "observed" : status === "valid_empty" ? "empty" : "ambiguous" };
}
function duration(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,9})?s$/.test(value)) throw new Error("INVALID_SOURCE_DATA");
  return numberOrNull(value.slice(0, -1));
}

/** Input is an explicit SQL projection, never an entire provider record. */
export function normalizeWearable(input: unknown): WearableData {
  const data = object(input);
  return {
    historyStart: data.historyStart == null ? null : civilDate(data.historyStart),
    days: array(data.days, 366).map(value => {
      const row = object(value);
      return {
        date: civilDate(row.date), dayStatus: oneOf(row.dayStatus, ["provisional", "closed"]),
        observedAt: instant(row.observedAt), cutoffAt: row.cutoffAt == null ? null : instant(row.cutoffAt),
        sleepMinutes: metric(row.sleepMinutes, availability(row.sleepAvailability)),
        sleepProcessing: oneOf(row.sleepProcessing, ["pending", "processed", "unknown"]),
        restingHeartRateBpm: metric(row.restingHeartRateBpm, availability(row.rhrAvailability)),
        hrvMilliseconds: metric(row.hrvMilliseconds, availability(row.hrvAvailability)),
        exerciseAvailability: availability(row.exerciseAvailability),
      };
    }),
    runs: array(data.runs).map(value => {
      const row = object(value), startAt = instant(row.startAt), endAt = instant(row.endAt);
      const elapsedSeconds = (Date.parse(endAt) - Date.parse(startAt)) / 1000;
      if (elapsedSeconds <= 0) throw new Error("INVALID_SOURCE_DATA");
      const millimeters = numberOrNull(row.distanceMillimeters);
      const distanceMeters = millimeters === null ? null : millimeters / 1000;
      const activeSeconds = duration(row.activeDuration);
      if (activeSeconds !== null && activeSeconds > elapsedSeconds) throw new Error("INVALID_SOURCE_DATA");
      return { id: text(row.id), date: civilDate(row.date), startAt, endAt,
        distanceMeters, elapsedSeconds, activeSeconds,
        elapsedPaceSecondsPerKm: distanceMeters !== null && distanceMeters > 0 ? elapsedSeconds / (distanceMeters / 1000) : null,
      } satisfies Run;
    }),
  };
}
