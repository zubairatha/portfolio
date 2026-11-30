import "server-only";
import { usableSourceEntry } from "./wearable-cache-policy";
type Entry<T> = { readAt: string; data: T };
type Cache = { fetch(request: Request): Promise<Response> };
type Claim<T> = { kind: "hit" | "retry" | "busy" | "load"; entry: Entry<T> | null; token?: string; startedAt?: number };
type Clock = { now(): number; wait(ms: number): Promise<void> };
const clock: Clock = { now: Date.now, wait: ms => new Promise(resolve => setTimeout(resolve, ms)) };
export async function readScheduledCache<T>(cache: Cache, key: string, load: () => Promise<T>, time: Clock = clock): Promise<Entry<T>> {
  const call = (action: string, body: unknown) => cache.fetch(new Request(`https://motion-cache/scheduled/${action}?key=${key}`, { method: "POST", body: JSON.stringify(body) }));
  const deadline = time.now() + 8_000;
  let delay = 100;
  for (;;) {
    const response = await call("claim", {});
    if (!response.ok) throw new Error("MOTION_CACHE_UNAVAILABLE");
    const claim = await response.json() as Claim<T>;
    if (claim.kind !== "load") {
      if (usableSourceEntry(claim.entry, time.now())) return claim.entry!;
      if (claim.kind !== "busy" || time.now() >= deadline) throw new Error("MOTION_SOURCE_UNAVAILABLE");
      // Cold visitors briefly wait for the shared attempt; warm visitors use last-good.
      await time.wait(Math.min(delay, Math.max(0, deadline - time.now())));
      delay = Math.min(delay * 2, 1_000);
      continue;
    }
    let data: T;
    try { data = await load(); }
    catch {
      const failed = await call("fail", { token: claim.token });
      if (failed.ok && usableSourceEntry(claim.entry, time.now())) return claim.entry!;
      throw new Error("MOTION_SOURCE_UNAVAILABLE");
    }
    // Stamp read start, not publication: crossing a checkpoint during SQL must
    // not claim verification after that checkpoint or undo invalidation.
    const entry = { readAt: new Date(claim.startedAt!).toISOString(), data };
    const published = await call("complete", { token: claim.token, entry });
    if (published.ok) return entry;
    if (published.status !== 409 && usableSourceEntry(claim.entry, time.now())) return claim.entry!;
    throw new Error("MOTION_SOURCE_UNAVAILABLE");
  }
}
