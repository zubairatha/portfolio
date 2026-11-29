import "server-only";
import { unstable_cache } from "next/cache";
import { querySource } from "./database";
import { normalizeWearable } from "./normalize";
import { normalizeStrength } from "./strength";
import { STRENGTH_QUERY, WEARABLE_QUERY } from "./queries";

export const WEARABLE_TTL = 300;
export const STRENGTH_TTL = 60;
export const SOURCE_TAGS = { wearable: "motion:wearable", strength: "motion:strength" };

// Rethrow sanitized errors: throwing preserves Next's last-good entry.
// Include schema version and configuration namespace so rotations cannot reuse old data.
export const readWearable = unstable_cache(async (start: string, end: string, namespace: string) => {
  void namespace;
  try {
    const data = normalizeWearable(await querySource("wearable", WEARABLE_QUERY, [start, end]));
    return { readAt: new Date().toISOString(), data };
  } catch {
    // Next logs background-revalidation failures. Do not pass it driver errors or causes.
    throw new Error("MOTION_WEARABLE_UNAVAILABLE");
  }
}, ["motion-wearable-v1"], { revalidate: WEARABLE_TTL, tags: [SOURCE_TAGS.wearable] });

export const readStrength = unstable_cache(async (start: string, end: string, namespace: string) => {
  void namespace;
  try {
    const data = normalizeStrength(await querySource("strength", STRENGTH_QUERY, [start, end]));
    return { readAt: new Date().toISOString(), data };
  } catch {
    throw new Error("MOTION_STRENGTH_UNAVAILABLE");
  }
}, ["motion-strength-v1"], { revalidate: STRENGTH_TTL, tags: [SOURCE_TAGS.strength] });
