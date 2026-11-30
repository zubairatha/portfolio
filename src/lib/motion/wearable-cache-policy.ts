/** UTC checkpoints aligned with the existing six daily sync dispatches. */
// Sync starts at 00:17, 04:17, ... UTC. Reads check at :30/:35/:40/:45.
export const SCHEDULE_RETRY_MS = 300_000;
export const SCHEDULE_LEASE_MS = 15_000;
export const SOURCE_MAX_AGE_MS = 86_400_000;
export function wearableCachePolicy(value = process.env.MOTION_WEARABLE_CACHE_POLICY): "schedule" | "ttl" {
  // Unknown values safely fall back to the shorter original cache policy.
  return value === undefined || value === "schedule" ? "schedule" : "ttl";
}
export function wearableCheckpoint(now: number): number {
  const cycle = 4 * 3_600_000, firstOffset = 30 * 60_000;
  const first = Math.floor((now - firstOffset) / cycle) * cycle + firstOffset;
  return first + Math.min(3, Math.floor((now - first) / SCHEDULE_RETRY_MS)) * SCHEDULE_RETRY_MS;
}
export function usableSourceEntry(entry: { readAt: string } | undefined | null, now: number): boolean {
  const age = entry ? now - Date.parse(entry.readAt) : Infinity;
  return Number.isFinite(age) && age >= 0 && age <= SOURCE_MAX_AGE_MS;
}
