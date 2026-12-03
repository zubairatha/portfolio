import { test } from "node:test";
import assert from "node:assert/strict";
import { wearableCachePolicy, wearableCheckpoint } from "../../src/lib/motion/wearable-cache-policy";
import { readScheduledCache } from "../../src/lib/motion/scheduled-cache";
import { readThroughWorkerCache } from "../../src/lib/motion/worker-cache";
import { MotionSourceCache } from "../../cloudflare/source-cache";
import { sourceResult } from "../../src/lib/motion/assemble";
import { STRENGTH_TTL } from "../../src/lib/motion/cache-policy";

function setup(at = "2026-11-30T08:20:00Z") {
  let now = Date.parse(at), pending = Promise.resolve();
  const values = new Map<string, unknown>();
  const state = { storage: {
    async get<T>(key: string) { return structuredClone(values.get(key)) as T | undefined; },
    async put(key: string, value: unknown) { values.set(key, structuredClone(value)); },
    async delete(keys: string | string[]) { for (const key of Array.isArray(keys) ? keys : [keys]) values.delete(key); },
    async deleteAll() { values.clear(); },
  }, blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T> {
    const result = pending.then(fn); pending = result.then(() => {}, () => {}); return result;
  } };
  const realNow = Date.now;
  Date.now = () => now;
  const cache = new MotionSourceCache(state);
  return { cache, state, values, clock: { now: () => now, wait: async (ms: number) => { now += ms; } },
    at: (value: string) => { now = Date.parse(value); }, advance: (ms: number) => { now += ms; }, restore: () => { Date.now = realNow; } };
}
test("UTC checkpoints handle exact boundaries, midnight, EST/EDT and inactive gaps", () => {
  const cases = [
    ["2026-11-30T08:19:59.999Z", "2026-11-30T04:35:00Z"],
    ["2026-11-30T08:20:00Z", "2026-11-30T08:20:00Z"],
    ["2026-11-30T08:24:59.999Z", "2026-11-30T08:20:00Z"],
    ["2026-11-30T08:25:00Z", "2026-11-30T08:25:00Z"],
    ["2026-11-30T08:30:00Z", "2026-11-30T08:30:00Z"],
    ["2026-11-30T08:35:00Z", "2026-11-30T08:35:00Z"],
    ["2026-11-30T08:40:00Z", "2026-11-30T08:35:00Z"],
    ["2026-11-30T08:45:00Z", "2026-11-30T08:35:00Z"],
    ["2026-11-30T19:28:00-05:00", "2026-12-01T00:25:00Z"],
    ["2026-11-30T12:19:59Z", "2026-11-30T08:35:00Z"],
    ["2026-12-01T00:00:00Z", "2026-11-30T20:35:00Z"],
    ["2026-03-08T04:20:00-04:00", "2026-03-08T08:20:00Z"],
    ["2026-11-01T03:20:00-05:00", "2026-11-01T08:20:00Z"],
  ];
  for (const [now, expected] of cases) assert.equal(wearableCheckpoint(Date.parse(now)), Date.parse(expected));
  assert.equal(wearableCachePolicy("schedule"), "schedule");
  for (const value of ["ttl", "off", "", "typo"]) assert.equal(wearableCachePolicy(value), "ttl");
  const saved = process.env.MOTION_WEARABLE_CACHE_POLICY;
  try {
    delete process.env.MOTION_WEARABLE_CACHE_POLICY; assert.equal(wearableCachePolicy(), "schedule");
    process.env.MOTION_WEARABLE_CACHE_POLICY = "ttl"; assert.equal(wearableCachePolicy(), "ttl");
    process.env.MOTION_WEARABLE_CACHE_POLICY = "schedule"; assert.equal(wearableCachePolicy(), "schedule");
  } finally {
    if (saved === undefined) delete process.env.MOTION_WEARABLE_CACHE_POLICY;
    else process.env.MOTION_WEARABLE_CACHE_POLICY = saved;
  }
});
test("four checks per cycle, late completion found inside window, late-after-window update waits", async () => {
  const f = setup();
  try {
    let reads = 0, database = "old";
    const load = async () => { reads++; return database; };
    assert.equal((await readScheduledCache(f.cache, "wearable", load, f.clock)).data, "old");
    f.at("2026-11-30T08:24:00Z"); await readScheduledCache(f.cache, "wearable", load, f.clock);
    f.at("2026-11-30T08:25:00Z"); await readScheduledCache(f.cache, "wearable", load, f.clock);
    database = "updated-inside-window";
    f.at("2026-11-30T08:30:00Z"); assert.equal((await readScheduledCache(f.cache, "wearable", load, f.clock)).data, database);
    f.at("2026-11-30T08:35:00Z"); const last = await readScheduledCache(f.cache, "wearable", load, f.clock);
    database = "updated-too-late";
    f.at("2026-11-30T10:50:00Z");
    assert.deepEqual(await readScheduledCache(f.cache, "wearable", load, f.clock), last);
    assert.equal(reads, 4);
    // Database-read age stays honest, even while the longer cache is deliberately reused.
    assert.equal(sourceResult({ status: "fulfilled", value: last }, 300, Date.now()).status, "stale");
    f.at("2026-11-30T12:20:00Z"); assert.equal((await readScheduledCache(f.cache, "wearable", load, f.clock)).data, database);
    assert.equal(reads, 5);
  } finally { f.restore(); }
});
test("missed checkpoints require one current read; range rollover and restart use correct keys", async () => {
  const f = setup("2026-11-30T09:50:00Z");
  try {
    let reads = 0; const load = async () => ++reads;
    const first = await readScheduledCache(f.cache, "range-a", load, f.clock);
    const restart = new MotionSourceCache(f.state);
    assert.deepEqual(await readScheduledCache(restart, "range-a", load, f.clock), first);
    await readScheduledCache(restart, "range-b", load, f.clock);
    assert.equal(reads, 2);
  } finally { f.restore(); }
});
test("outage cooldown survives restart, preserves timestamp and hides over-24h entries", async () => {
  const f = setup();
  try {
    const good = await readScheduledCache(f.cache, "wearable", async () => 0, f.clock);
    let failures = 0; const fail = async (): Promise<number> => { failures++; throw Error("PRIVATE_EXCEPTION"); };
    f.at("2026-11-30T08:25:00Z");
    assert.deepEqual(await readScheduledCache(f.cache, "wearable", fail, f.clock), good);
    const restart = new MotionSourceCache(f.state);
    for (let i = 0; i < 20; i++) assert.deepEqual(await readScheduledCache(restart, "wearable", fail, f.clock), good);
    assert.equal(failures, 1);
    f.at("2026-11-30T08:30:00Z"); await readScheduledCache(restart, "wearable", fail, f.clock);
    assert.equal(failures, 2);
    f.at("2026-12-01T08:20:00.001Z");
    await assert.rejects(readScheduledCache(restart, "wearable", fail, f.clock), /^Error: MOTION_SOURCE_UNAVAILABLE$/);
    await assert.rejects(readScheduledCache(restart, "wearable", fail, f.clock), /^Error: MOTION_SOURCE_UNAVAILABLE$/);
    assert.equal(failures, 3);
  } finally { f.restore(); }
});
test("warm concurrent visitors share a lease and keep last-good during refresh", async () => {
  const f = setup();
  try {
    const first = await readScheduledCache(f.cache, "wearable", async () => 1, f.clock);
    f.at("2026-11-30T08:25:00Z");
    let release!: () => void, started!: () => void, reads = 0;
    const ready = new Promise<void>(resolve => { started = resolve; });
    const blocked = readScheduledCache(f.cache, "wearable", async () => {
      reads++; started(); await new Promise<void>(resolve => { release = resolve; }); return 2;
    }, f.clock);
    await ready;
    for (let i = 0; i < 10; i++) assert.deepEqual(await readScheduledCache(new MotionSourceCache(f.state), "wearable", async () => { reads++; return 99; }, f.clock), first);
    release(); assert.equal((await blocked).data, 2); assert.equal(reads, 1);
  } finally { f.restore(); }
});
test("cold waiter receives shared result; abandoned leases recover and newer writers fence older ones", async () => {
  const f = setup();
  try {
    const call = (action: string, body: unknown = {}) => f.cache.fetch(new Request(`https://cache/scheduled/${action}?key=cold`, { method: "POST", body: JSON.stringify(body) }));
    const first = await (await call("claim")).json();
    let waits = 0;
    const result = await readScheduledCache(f.cache, "cold", async () => { throw Error("DUPLICATE_READ"); }, {
      now: f.clock.now, wait: async () => { waits++; await call("complete", { token: first.token, entry: { readAt: new Date(first.startedAt).toISOString(), data: 7 } }); },
    });
    assert.equal(result.data, 7); assert.equal(waits, 1);
    f.at("2026-11-30T08:25:00Z"); const abandoned = await (await call("claim")).json();
    f.advance(15_000); const newer = await (await call("claim")).json();
    assert.equal((await call("complete", { token: abandoned.token, entry: { readAt: new Date(abandoned.startedAt).toISOString(), data: 99 } })).status, 409);
    assert.equal((await call("complete", { token: newer.token, entry: { readAt: new Date(newer.startedAt).toISOString(), data: 8 } })).status, 204);
  } finally { f.restore(); }
});
test("invalidation fences in-flight refresh; crossing a checkpoint cannot claim a later read", async () => {
  const f = setup("2026-11-30T08:24:59Z");
  try {
    let reads = 0;
    const first = await readScheduledCache(f.cache, "wearable", async () => { reads++; f.advance(2_000); return 1; }, f.clock);
    assert.equal(first.readAt, "2026-11-30T08:24:59.000Z");
    await readScheduledCache(f.cache, "wearable", async () => { reads++; return 2; }, f.clock);
    assert.equal(reads, 2);
    f.at("2026-11-30T08:30:00Z");
    await assert.rejects(readScheduledCache(f.cache, "wearable", async () => {
      await f.cache.fetch(new Request("https://cache/clear", { method: "POST" })); return 3;
    }, f.clock), /^Error: MOTION_SOURCE_UNAVAILABLE$/);
    assert.equal((await readScheduledCache(f.cache, "wearable", async () => 4, f.clock)).data, 4);
  } finally { f.restore(); }
});
test("off returns to 300s reads; strength reuses data until its independent 15-minute expiry", async () => {
  const f = setup();
  try {
    let reads = 0; const load = async () => ++reads;
    await readScheduledCache(f.cache, "wearable", load, f.clock);
    f.advance(600_000);
    await readThroughWorkerCache(f.cache, "wearable", 300, load);
    f.advance(299_000); await readThroughWorkerCache(f.cache, "wearable", 300, load);
    assert.equal(reads, 2);
    f.advance(1_000); await readThroughWorkerCache(f.cache, "wearable", 300, load);
    assert.equal(reads, 3);
    assert.equal(STRENGTH_TTL, 900);
    await readThroughWorkerCache(f.cache, "strength", STRENGTH_TTL, load);
    f.advance(899_999); await readThroughWorkerCache(f.cache, "strength", STRENGTH_TTL, load);
    assert.equal(reads, 4);
    f.advance(1); await readThroughWorkerCache(f.cache, "strength", STRENGTH_TTL, load);
    assert.equal(reads, 5);
  } finally { f.restore(); }
});
test("oversized replacement preserves last-good and bounds rejected attempts", async () => {
  const f = setup();
  try {
    const good = await readScheduledCache(f.cache, "wearable", async () => "good", f.clock);
    f.advance(300_000); let reads = 0;
    const huge = async () => { reads++; return "x".repeat(2_000_001); };
    assert.deepEqual(await readScheduledCache(f.cache, "wearable", huge, f.clock), good);
    assert.deepEqual(await readScheduledCache(f.cache, "wearable", huge, f.clock), good);
    assert.equal(reads, 1);
  } finally { f.restore(); }
});
test("cold wait is bounded and coordination storage stays capped", async () => {
  const f = setup();
  try {
    const claim = (key: string) => f.cache.fetch(new Request(`https://cache/scheduled/claim?key=${key}`, { method: "POST", body: "{}" }));
    await claim("busy"); let reads = 0;
    await assert.rejects(readScheduledCache(f.cache, "busy", async () => ++reads, f.clock), /^Error: MOTION_SOURCE_UNAVAILABLE$/);
    assert.equal(reads, 0);
    assert.equal(Date.now(), Date.parse("2026-11-30T08:20:08Z"));
    for (let i = 0; i < 130; i++) await claim(`range-${i}`);
    assert.equal(Object.keys(f.values.get("scheduled:index") as object).length, 128);
    assert.equal([...f.values.keys()].filter(key => key.startsWith("scheduled:") && key !== "scheduled:index").length, 128);
  } finally { f.restore(); }
});
