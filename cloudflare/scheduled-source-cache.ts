import { SCHEDULE_LEASE_MS, SCHEDULE_RETRY_MS, SOURCE_MAX_AGE_MS, usableSourceEntry, wearableCheckpoint } from "../src/lib/motion/wearable-cache-policy";
import type { CacheEntry } from "./source-cache";
import { cacheEntryFits } from "./cache-entry-size";
type Record = { entry?: CacheEntry; lease?: { token: string; startedAt: number }; retryAt?: number };
type Storage = { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void>; delete(keys: string | string[]): Promise<unknown> };
/** Called inside the source object's short concurrency gate. Never performs SQL. */
export async function scheduledCacheRequest(storage: Storage, key: string, path: string, input: unknown, now: number): Promise<Response> {
  const name = `scheduled:${key}`;
  const record = await storage.get<Record>(name) ?? {};
  if (record.entry && !usableSourceEntry(record.entry, now)) delete record.entry;
  if (path === "/scheduled/claim") {
    if (record.entry && Date.parse(record.entry.readAt) >= wearableCheckpoint(now)) return Response.json({ kind: "hit", entry: record.entry });
    if ((record.retryAt ?? 0) > now) return Response.json({ kind: "retry", entry: record.entry ?? null });
    if (record.lease && now - record.lease.startedAt < SCHEDULE_LEASE_MS) return Response.json({ kind: "busy", entry: record.entry ?? null });
    record.lease = { token: crypto.randomUUID(), startedAt: now };
    delete record.retryAt;
    // Bound health entries AND coordination records, including cold failures.
    const index = await storage.get<{ [key: string]: number }>("scheduled:index") ?? {};
    const expired = Object.keys(index).filter(k => now - index[k] > SOURCE_MAX_AGE_MS);
    for (const k of expired) delete index[k];
    index[key] = now;
    const overflow = Object.keys(index).sort((a, b) => index[a] - index[b]).slice(0, Math.max(0, Object.keys(index).length - 128));
    for (const k of overflow) delete index[k];
    const removed = [...expired, ...overflow];
    if (removed.length) await storage.delete(removed.map(k => `scheduled:${k}`));
    await storage.put("scheduled:index", index);
    await storage.put(name, record);
    return Response.json({ kind: "load", entry: record.entry ?? null, ...record.lease });
  }
  const body = input as { token?: string; entry?: CacheEntry } | null;
  // Purge, expired lease or a newer attempt fences the old reader.
  if (!body?.token || body.token !== record.lease?.token || now - record.lease.startedAt >= SCHEDULE_LEASE_MS) return new Response(null, { status: 409 });
  if (path !== "/scheduled/complete" && path !== "/scheduled/fail") return new Response(null, { status: 404 });
  const entry = body.entry;
  const valid = path === "/scheduled/complete" && entry && usableSourceEntry(entry, now) &&
    Date.parse(entry.readAt) === record.lease.startedAt && cacheEntryFits(entry);
  if (valid) { record.entry = entry; delete record.retryAt; }
  else record.retryAt = now + SCHEDULE_RETRY_MS;
  delete record.lease;
  await storage.put(name, record); // Publish a complete replacement atomically.
  return new Response(null, { status: path === "/scheduled/complete" && !valid ? 413 : 204 });
}
