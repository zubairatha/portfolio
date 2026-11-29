import "server-only";
import { createHash } from "node:crypto";
import { readStrength, readWearable, STRENGTH_TTL, WEARABLE_TTL } from "./cache";
import { assembleMotion, sourceResult } from "./assemble";
import { validateRange } from "./range";
import type { DateRange } from "./types";

function namespace(source: "WEARABLE" | "STRENGTH"): string {
  // Hash only for cache isolation, never return or log connection strings.
  return createHash("sha256").update(process.env[`MOTION_${source}_DATABASE_URL`] ?? "unconfigured")
    .update(process.env.MOTION_CACHE_VERSION ?? "1").digest("hex");
}
/** Trusted server entry point. Call only after authenticating and authorizing the owner. */
export async function getMotionSnapshot(input: DateRange) {
  const range = validateRange(input);
  const [wearable, strength] = await Promise.allSettled([
    readWearable(range.start, range.endExclusive, namespace("WEARABLE")),
    readStrength(range.start, range.endExclusive, namespace("STRENGTH")),
  ]);
  const now = Date.now();
  return assembleMotion(range, sourceResult(wearable, WEARABLE_TTL, now), sourceResult(strength, STRENGTH_TTL, now));
}
