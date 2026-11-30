import { test } from "node:test";
import assert from "node:assert/strict";
import { MotionSourceCache } from "../../cloudflare/source-cache";
import { readThroughWorkerCache } from "../../src/lib/motion/worker-cache";

function state() {
  const values = new Map<string, unknown>();
  let pending = Promise.resolve();
  return { values, storage: {
    async get<T>(key: string) { return structuredClone(values.get(key)) as T | undefined; },
    async put(key: string, value: unknown) { values.set(key, structuredClone(value)); },
    async delete(keys: string | string[]) { for (const key of Array.isArray(keys) ? keys : [keys]) values.delete(key); },
    async deleteAll() { values.clear(); },
  }, blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
    const result = pending.then(callback); pending = result.then(() => {}, () => {}); return result;
  } };
}
const url = "https://motion-cache/read?key=synthetic";
test("source cache persists across instances and invalidation rejects an in-flight obsolete write", async () => {
  const storage = state(), cache = new MotionSourceCache(storage);
  const first = await (await cache.fetch(new Request(url))).json();
  const entry = { readAt: new Date().toISOString(), data: { measuredZero: 0, missing: null } };
  assert.equal((await cache.fetch(new Request(url, { method: "PUT", body: JSON.stringify({ generation: first.generation, entry }) }))).status, 204);
  const restart = new MotionSourceCache(storage);
  assert.deepEqual((await (await restart.fetch(new Request(url))).json()).entry, entry);
  await cache.fetch(new Request("https://motion-cache/clear", { method: "POST" }));
  assert.equal((await cache.fetch(new Request(url, { method: "PUT", body: JSON.stringify({ generation: first.generation, entry }) }))).status, 409);
  assert.equal((await (await restart.fetch(new Request(url))).json()).entry, null);
});
test("request-driven cache reuses fresh reads, preserves original stale timestamp on outage and hides over-age data", async () => {
  const storage = state(), cache = new MotionSourceCache(storage); let reads = 0;
  const load = async () => { reads++; return { synthetic: true }; };
  const first = await readThroughWorkerCache(cache, "synthetic", 300, load);
  const second = await readThroughWorkerCache(cache, "synthetic", 300, load);
  assert.equal(reads, 1); assert.equal(first.readAt, second.readAt);
  const old = new Date(Date.now() - 400_000).toISOString();
  storage.values.set("entry:synthetic", { ...first, readAt: old });
  const fail = async (): Promise<{ synthetic: boolean }> => { throw new Error("DO_NOT_EXPOSE"); };
  assert.equal((await readThroughWorkerCache(cache, "synthetic", 300, fail)).readAt, old);
  storage.values.set("entry:synthetic", { ...first, readAt: new Date(Date.now() - 86_400_001).toISOString() });
  await assert.rejects(readThroughWorkerCache(cache, "synthetic", 300, fail), /^Error: MOTION_SOURCE_UNAVAILABLE$/);
});
test("clearing one source does not clear another source", async () => {
  const wearable = new MotionSourceCache(state()), strength = new MotionSourceCache(state());
  await readThroughWorkerCache(wearable, "synthetic", 300, async () => "wearable");
  const first = await readThroughWorkerCache(strength, "synthetic", 60, async () => "strength");
  await wearable.fetch(new Request("https://motion-cache/clear", { method: "POST" }));
  assert.equal((await readThroughWorkerCache(strength, "synthetic", 60, async () => "unexpected")).readAt, first.readAt);
});
