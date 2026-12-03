import "server-only";
import { createHash } from "node:crypto";
import { readStrength, readWearable, STRENGTH_TTL, WEARABLE_TTL } from "./cache";
import { assembleMotion, sourceResult } from "./assemble";
import { addDays, todayInDetroit, validateRange } from "./range";
import { collectHistory, historyRange } from "./history";
import type { MotionHistory } from "./types";
import type { DateRange } from "./types";

function namespace(source: "WEARABLE" | "STRENGTH"): string {
  // Hash only for cache isolation, never return or log connection strings.
  return createHash("sha256").update(process.env[`MOTION_${source}_DATABASE_URL`] ?? "unconfigured")
    .update(process.env.MOTION_CACHE_VERSION ?? "1").digest("hex");
}
/** Public normalized read. Database credentials and raw source records stay server-only. */
export async function getMotionSnapshot(input: DateRange) {
  const range = validateRange(input);
  const [wearable, strength] = await Promise.allSettled([
    readWearable(range.start, range.endExclusive, namespace("WEARABLE")),
    readStrength(range.start, range.endExclusive, namespace("STRENGTH")),
  ]);
  const now = Date.now();
  return assembleMotion(range, sourceResult(wearable, WEARABLE_TTL, now), sourceResult(strength, STRENGTH_TTL, now));
}

export async function getMotionHistory(): Promise<MotionHistory> {
  const end = addDays(todayInDetroit(), 1);
  const results = await Promise.allSettled([
    collectHistory((start, end) => readWearable(start, end, namespace("WEARABLE")), end, "wearable"),
    collectHistory((start, end) => readStrength(start, end, namespace("STRENGTH")), end, "strength"),
  ]);
  const now = Date.now();
  const wearable = sourceResult(results[0], WEARABLE_TTL, now), strength = sourceResult(results[1], STRENGTH_TTL, now);
  return { ...assembleMotion(historyRange(wearable.data, strength.data, end), wearable, strength),
    historyComplete: { wearable: wearable.data !== null, strength: strength.data !== null } };
}
