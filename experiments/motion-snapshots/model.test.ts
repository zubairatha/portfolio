import assert from "node:assert/strict";
import { test } from "node:test";
import { begin, initial, MAX_AGE, notify, publish, serve } from "./model";
import { collectHistory } from "../../src/lib/motion/history";
import { assembleMotion, sourceResult } from "../../src/lib/motion/assemble";
import { addDays, todayInDetroit, WEARABLE_START } from "../../src/lib/motion/range";
import type { StrengthData, WearableData } from "../../src/lib/motion/types";
const now = Date.parse("2026-11-30T12:00:00Z"), readAt = new Date(now).toISOString();
const valid = () => true; // Synthetic protocol tests; not a production DTO validator.
test("bootstrap and reads never initiate generation", () => {
  const state = initial();
  for (let i = 0; i < 50; i++) assert.equal(serve(state, now).status, 503);
  assert.equal(state.attempt, 0);
});
test("duplicate notifications, coalesced batch and delayed older notification", () => {
  const state = initial();
  assert.equal(notify(state, "a"), true); assert.equal(notify(state, "a"), false);
  notify(state, "c"); notify(state, "b");
  const ticket = begin(state);
  assert.equal(ticket.generation, 3);
  assert.equal(publish(state, ticket, "wearable", {}, readAt, now, valid), true);
  assert.equal(serve(state, now).status, 200);
});
test("superseded reads and retries cannot replace the newer publication", async () => {
  const state = initial(); notify(state, "a"); const older = begin(state);
  notify(state, "b"); const newer = begin(state);
  assert.equal(publish(state, newer, "strength", { corrected: true }, readAt, now, valid), true);
  const body = await serve(state, now).text();
  assert.equal(publish(state, older, "strength", {}, readAt, now, valid), false);
  const retry = begin(state), retry2 = begin(state);
  assert.equal(publish(state, retry, "strength", {}, readAt, now, valid), false);
  assert.equal(publish(state, retry2, "strength", { corrected: true }, readAt, now, valid), true);
  assert.equal(await serve(state, now).text(), body);
});
test("failed validation/oversize preserve last good and original freshness", async () => {
  const state = initial(), ticket = begin(state);
  publish(state, ticket, "wearable", {}, readAt, now, valid);
  const saved = state.current;
  assert.equal(publish(state, ticket, "wearable", { replaced: true }, readAt, now, valid), false);
  const next = begin(state);
  assert.throws(() => publish(state, next, "wearable", {}, readAt, now, () => false));
  assert.throws(() => publish(state, next, "wearable", "é".repeat(600_000), readAt, now, valid));
  assert.throws(() => publish(state, next, "wearable", {}, new Date(now + 1).toISOString(), now, valid));
  assert.equal(state.current, saved);
  assert.equal(serve(state, now + MAX_AGE).status, 200);
  assert.equal(serve(state, now + MAX_AGE + 1).status, 503);
  assert.equal((await serve(state, now).text()).includes(readAt), true);
});
test("restart retains state; purge epoch rejects every pre-purge ticket", () => {
  const state = initial(); const old = begin(state);
  const restored = structuredClone(state);
  assert.equal(publish(restored, old, "wearable", {}, readAt, now, valid), true);
  assert.equal(publish(initial(), old, "wearable", {}, readAt, now, valid), false);
});
test("independent outage, complete replacement removes deleted stable IDs", async () => {
  const wearable = initial(), strength = initial();
  publish(wearable, begin(wearable), "wearable", { ids: ["stable-a", "deleted-b"] }, readAt, now, valid);
  publish(wearable, begin(wearable), "wearable", { ids: ["stable-a"] }, readAt, now, valid);
  assert.equal((await serve(wearable, now).text()).includes("deleted-b"), false);
  assert.equal(serve(strength, now).status, 503);
  assert.equal(serve(wearable, now).headers.get("cache-control"), "private, no-store, max-age=0");
});
test("existing history traversal rejects failed partial history", async () => {
  const page: StrengthData = { historyStart: "2020-01-01", exercises: [], sessions: [], sets: [], topSets: [], personalRecords: [] };
  let reads = 0;
  await assert.rejects(collectHistory(async () => { if (++reads === 2) throw Error("synthetic failure"); return { data: page, readAt }; }, "2026-12-01", "strength"));
  assert.equal(reads, 2);
});
test("Detroit date rollover extends calendar without a new source verification", () => {
  for (const [before, after] of [["2026-12-01T04:59:59Z", "2026-12-01T05:00:00Z"],
    ["2026-03-08T06:59:59Z", "2026-03-09T04:00:00Z"], ["2026-11-01T05:59:59Z", "2026-11-02T05:00:00Z"]]) {
    const start = todayInDetroit(new Date(before)), endExclusive = addDays(todayInDetroit(new Date(after)), 1);
    const data: WearableData = { historyStart: start, days: [], runs: [] };
    const source = sourceResult({ status: "fulfilled", value: { readAt: before, data } }, 300, Date.parse(after));
    const view = assembleMotion({ start, endExclusive }, source, { status: "unavailable", readAt: null, data: null });
    assert.equal(view.calendar.at(-1)?.wearableCoverage, addDays(endExclusive, -1) < WEARABLE_START ? "not_tracked" : source.status === "unavailable" ? "unavailable" : "missing");
    assert.equal(view.wearable.readAt, source.readAt);
    assert.equal(view.range.endExclusive, endExclusive);
  }
});
