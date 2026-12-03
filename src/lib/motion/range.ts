import type { DateRange } from "./types";

export const WEARABLE_START = "2026-11-21";
export const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;

export function civilDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("INVALID_DATE");
  const time = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new Error("INVALID_DATE");
  return value;
}
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${civilDate(date)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
export function todayInDetroit(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Detroit", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function validateRange(range: DateRange, now = new Date()): DateRange {
  const start = civilDate(range.start), endExclusive = civilDate(range.endExclusive);
  const length = (Date.parse(endExclusive) - Date.parse(start)) / DAY_MS;
  if (length < 1 || length > MAX_RANGE_DAYS || endExclusive > addDays(todayInDetroit(now), 1)) throw new Error("INVALID_RANGE");
  return { start, endExclusive };
}
export function parseRange(params: URLSearchParams, now = new Date()): DateRange {
  if ([...params.keys()].some(key => !["start", "endExclusive"].includes(key)) ||
      params.getAll("start").length > 1 || params.getAll("endExclusive").length > 1) throw new Error("INVALID_RANGE");
  const endExclusive = params.get("endExclusive") ?? addDays(todayInDetroit(now), 1);
  return validateRange({ start: params.get("start") ?? addDays(endExclusive, -30), endExclusive }, now);
}
export function rangeDates(range: DateRange): string[] {
  const result: string[] = [];
  for (let date = range.start; date < range.endExclusive; date = addDays(date, 1)) result.push(date);
  return result;
}
