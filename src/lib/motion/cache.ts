import "server-only";
import { unstable_cache } from "next/cache";
import { querySource } from "./database";
import { normalizeWearable } from "./normalize";
import { normalizeStrength } from "./strength";
import { STRENGTH_QUERY, WEARABLE_QUERY } from "./queries";
import { invalidateWorkerSource, isWorkerRuntime, readScheduledWorkerSource, readWorkerSource } from "./worker-cache";
import { wearableCachePolicy } from "./wearable-cache-policy";
import { readScheduledCache } from "./scheduled-cache";
import { localWearableCache } from "./local-source-cache";
import { STRENGTH_TTL, WEARABLE_TTL } from "./cache-policy";

export { STRENGTH_TTL, WEARABLE_TTL } from "./cache-policy";
export const SOURCE_TAGS = { wearable: "motion:wearable", strength: "motion:strength" };

// Rethrow sanitized errors: throwing preserves Next's last-good entry.
// Include schema version and configuration namespace so rotations cannot reuse old data.
const readWearableLocal = unstable_cache(async (start: string, end: string, namespace: string) => {
  void namespace;
  try {
    const data = normalizeWearable(await querySource("wearable", WEARABLE_QUERY, [start, end]));
    return { readAt: new Date().toISOString(), data };
  } catch {
    // Next logs background-revalidation failures. Do not pass it driver errors or causes.
    throw new Error("MOTION_WEARABLE_UNAVAILABLE");
  }
}, ["motion-wearable-v3"], { revalidate: WEARABLE_TTL, tags: [SOURCE_TAGS.wearable] });

const readStrengthLocal = unstable_cache(async (start: string, end: string, namespace: string) => {
  void namespace;
  try {
    const data = normalizeStrength(await querySource("strength", STRENGTH_QUERY, [start, end]));
    return { readAt: new Date().toISOString(), data };
  } catch {
    throw new Error("MOTION_STRENGTH_UNAVAILABLE");
  }
}, ["motion-strength-v2"], { revalidate: STRENGTH_TTL, tags: [SOURCE_TAGS.strength] });

export function readWearable(start: string, end: string, namespace: string) {
  if (wearableCachePolicy() === "schedule") {
    const key = `v3:${namespace}:${start}:${end}`;
    const load = async () => normalizeWearable(await querySource("wearable", WEARABLE_QUERY, [start, end]));
    return isWorkerRuntime() ? readScheduledWorkerSource(key, load) : readScheduledCache(localWearableCache, key, load);
  }
  return isWorkerRuntime() ? readWorkerSource("wearable", `v3:${namespace}:${start}:${end}`, WEARABLE_TTL,
    async () => normalizeWearable(await querySource("wearable", WEARABLE_QUERY, [start, end]))) : readWearableLocal(start, end, namespace);
}
export function readStrength(start: string, end: string, namespace: string) {
  return isWorkerRuntime() ? readWorkerSource("strength", `v2:${namespace}:${start}:${end}`, STRENGTH_TTL,
    async () => normalizeStrength(await querySource("strength", STRENGTH_QUERY, [start, end]))) : readStrengthLocal(start, end, namespace);
}
export async function invalidateSource(source: "wearable" | "strength") {
  if (isWorkerRuntime()) return invalidateWorkerSource(source);
  if (source === "wearable") await localWearableCache.fetch(new Request("https://motion-cache/clear", { method: "POST" }));
  const { revalidateTag } = await import("next/cache");
  revalidateTag(SOURCE_TAGS[source]);
}
