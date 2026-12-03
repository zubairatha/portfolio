/** Private internal source cache. No public route, database credential or sync job. */
import { scheduledCacheRequest } from "./scheduled-source-cache";
import { cacheEntryFits } from "./cache-entry-size";
export type CacheEntry = { readAt: string; data: unknown };
type Storage = {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(keys: string | string[]): Promise<unknown>;
  deleteAll(): Promise<void>;
};
type State = { storage: Storage; blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> };
export class MotionSourceCache {
  constructor(private state: State) {}
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url), key = url.searchParams.get("key");
    if (url.pathname !== "/clear" && (!key || key.length > 200 || !/^[a-zA-Z0-9:._-]+$/.test(key))) return new Response(null, { status: 400 });
    const scheduled = url.pathname.startsWith("/scheduled/");
    const body = request.method === "PUT" || scheduled && request.method === "POST" ? await request.json() as { generation: string; entry: CacheEntry } : null;
    return this.state.blockConcurrencyWhile(async () => {
      const storage = this.state.storage;
      if (request.method === "POST" && url.pathname === "/clear") {
        await storage.deleteAll(); await storage.put("generation", crypto.randomUUID());
        return new Response(null, { status: 204 });
      }
      if (scheduled) return request.method === "POST" ? scheduledCacheRequest(storage, key!, url.pathname, body, Date.now()) : new Response(null, { status: 405 });
      let generation = await storage.get<string>("generation");
      if (!generation) { generation = crypto.randomUUID(); await storage.put("generation", generation); }
      if (request.method === "GET") {
        let entry = await storage.get<CacheEntry>(`entry:${key}`);
        if (entry && (!Number.isFinite(Date.parse(entry.readAt)) || Date.now() - Date.parse(entry.readAt) > 86_400_000)) {
          await storage.delete(`entry:${key}`); entry = undefined;
        }
        return Response.json({ generation, entry: entry ?? null });
      }
      if (body && request.method === "PUT") {
        // An invalidation cannot be undone by a refresh already in flight.
        if (generation !== body.generation) return new Response(null, { status: 409 });
        if (!body.entry || !Number.isFinite(Date.parse(body.entry.readAt)) || Date.parse(body.entry.readAt) > Date.now() + 60_000 ||
            Date.now() - Date.parse(body.entry.readAt) > 86_400_000 || !cacheEntryFits(body.entry)) return new Response(null, { status: 413 });
        const index = await storage.get<Record<string, string>>("index") ?? {};
        const expired = Object.keys(index).filter(key => Date.now() - Date.parse(index[key]) > 86_400_000);
        for (const key of expired) delete index[key];
        if (expired.length) await storage.delete(expired.map(key => `entry:${key}`));
        index[key!] = body.entry.readAt;
        const keys = Object.keys(index).sort((a,b) => index[a].localeCompare(index[b]));
        const overflow = keys.slice(0, Math.max(0, keys.length - 128));
        for (const key of overflow) delete index[key];
        if (overflow.length) await storage.delete(overflow.map(key => `entry:${key}`));
        if (overflow.includes(key!)) { await storage.put("index", index); return new Response(null, { status: 204 }); }
        await storage.put(`entry:${key}`, body.entry); await storage.put("index", index);
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 405 });
    });
  }
}
