import "server-only";
import { readScheduledCache } from "./scheduled-cache";
type Source = "wearable" | "strength";
type Entry<T> = { readAt: string; data: T };
type Namespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
export function isWorkerRuntime() { return process.env.MOTION_RUNTIME === "cloudflare"; }
async function stub(source: Source) {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext();
  const binding = (env as unknown as { MOTION_SOURCE_CACHE?: Namespace }).MOTION_SOURCE_CACHE;
  if (!binding) throw new Error("MOTION_CACHE_NOT_CONFIGURED");
  return binding.get(binding.idFromName(source));
}
export async function readWorkerSource<T>(source: Source, key: string, ttl: number, load: () => Promise<T>): Promise<Entry<T>> {
  return readThroughWorkerCache(await stub(source), key, ttl, load);
}
export async function readScheduledWorkerSource<T>(key: string, load: () => Promise<T>): Promise<Entry<T>> {
  return readScheduledCache(await stub("wearable"), key, load);
}
export async function readThroughWorkerCache<T>(cache: { fetch(request: Request): Promise<Response> }, key: string, ttl: number, load: () => Promise<T>): Promise<Entry<T>> {
  const url = `https://motion-cache/read?key=${key}`;
  const response = await cache.fetch(new Request(url));
  if (!response.ok) throw new Error("MOTION_CACHE_UNAVAILABLE");
  const { entry, generation } = await response.json() as { entry: Entry<T> | null; generation: string };
  const age = entry ? Date.now() - Date.parse(entry.readAt) : Infinity;
  if (entry && age >= -60_000 && age < ttl * 1000) return entry;
  try {
    const data = await load(), result = { readAt: new Date(Date.now()).toISOString(), data };
    // Cache persistence is independent of a successful database read. A generation
    // mismatch rejects an obsolete write; it never undoes source invalidation.
    await cache.fetch(new Request(url, { method: "PUT", body: JSON.stringify({ generation, entry: result }) })).catch(() => {});
    return result;
  } catch {
    if (entry && age >= -60_000 && age <= 86_400_000) return entry;
    throw new Error("MOTION_SOURCE_UNAVAILABLE");
  }
}
export async function invalidateWorkerSource(source: Source) {
  const response = await (await stub(source)).fetch(new Request("https://motion-cache/clear", { method: "POST" }));
  if (!response.ok) throw new Error("MOTION_CACHE_UNAVAILABLE");
}
