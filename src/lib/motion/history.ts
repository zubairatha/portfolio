import { addDays, MAX_RANGE_DAYS, WEARABLE_START } from "./range";
import type { DateRange, StrengthData, WearableData } from "./types";

export const MAX_HISTORY_WINDOWS = 32;
export const MAX_HISTORY_ROWS = 100_000;
type Read<T> = (start: string, end: string) => Promise<{ readAt: string; data: T }>;

/** Walk backward without widening the existing 366-day query contract. */
export async function collectHistory<T extends WearableData | StrengthData>(
  read: Read<T>, endExclusive: string, source: "wearable" | "strength",
): Promise<{ readAt: string; data: T }> {
  let end = endExclusive, oldestRead = "", count = 0;
  const deadline = Date.now() + 25_000;
  const pages: T[] = [];
  for (;;) {
    if (pages.length >= MAX_HISTORY_WINDOWS || Date.now() > deadline) throw new Error("HISTORY_WINDOW_LIMIT");
    const start = addDays(end, -MAX_RANGE_DAYS);
    const page = await read(start, end);
    if (!oldestRead || page.readAt < oldestRead) oldestRead = page.readAt;
    pages.push(page.data);
    for (const values of Object.values(page.data)) if (Array.isArray(values)) count += values.length;
    if (count > MAX_HISTORY_ROWS) throw new Error("HISTORY_ROW_LIMIT");
    const first = page.data.historyStart;
    if (!first || first >= start || source === "wearable" && start <= WEARABLE_START) break;
    end = start;
  }
  const newest = pages[0];
  const unique = <V>(values: V[], id: (value: V) => string): V[] => {
    const result = new Map<string, V>();
    for (const value of values) { const key = id(value); if (result.has(key)) throw new Error("HISTORY_OVERLAP"); result.set(key, value); }
    return [...result.values()];
  };
  if (source === "wearable") {
    const data = pages as WearableData[];
    return { readAt: oldestRead, data: { ...newest,
      days: unique(data.flatMap(p => p.days), d => d.date).sort((a,b) => a.date.localeCompare(b.date)),
      runs: unique(data.flatMap(p => p.runs), r => r.id).sort((a,b) => a.startAt.localeCompare(b.startAt) || a.id.localeCompare(b.id)),
    } as T };
  }
  const data = pages as StrengthData[];
  return { readAt: oldestRead, data: { ...newest,
    sessions: unique(data.flatMap(p => p.sessions), s => s.id).sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    sets: unique(data.flatMap(p => p.sets), s => `${s.sessionId}:${s.position}`),
    topSets: unique(data.flatMap(p => p.topSets), s => `${s.sessionId}:${s.exerciseId}:${s.loadBasis}:${s.equipmentKey}`)
      .sort((a,b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId)),
  } as T };
}

export function historyRange(wearable: WearableData | null, strength: StrengthData | null, endExclusive: string): DateRange {
  const candidates = [addDays(endExclusive, -30), wearable?.historyStart, strength?.historyStart].filter((s): s is string => !!s && s < endExclusive);
  return { start: candidates.sort()[0], endExclusive };
}
