/** Node process CPU microbenchmark, NOT charged Worker CPU or an HTTP load test. */
import { assembleMotion } from "../../src/lib/motion/assemble";
import { initial, begin, publish, serve } from "./model";
import { addDays } from "../../src/lib/motion/range";
import type { WearableData } from "../../src/lib/motion/types";
const now = Date.parse("2026-11-30T12:00:00Z"), readAt = new Date(now).toISOString();
const elapsedCpu = (fn: () => void, n: number) => {
  const start = process.cpuUsage();
  for (let i = 0; i < n; i++) fn();
  const cpu = process.cpuUsage(start);
  return +((cpu.user + cpu.system) / n / 1000).toFixed(4);
};
for (const count of [10, 1000, 10000]) {
  const data: WearableData = { historyStart: "2026-11-21", days: [], runs: Array.from({ length: count }, (_, i) => ({
    id: `synthetic-${i}`, date: addDays("2026-11-21", i % 10), startAt: "2026-11-21T12:00:00Z", endAt: "2026-11-21T12:30:00Z",
    distanceMeters: 3000, elapsedSeconds: 1800, activeSeconds: null, elapsedPaceSecondsPerKm: 600,
  })) };
  const bytes = Buffer.byteLength(JSON.stringify(data));
  const state = initial();
  const fits = bytes < 990_000;
  if (fits) publish(state, begin(state), "wearable", data, readAt, now, () => true);
  const n = 200;
  const assembleSerialize = () => { JSON.stringify(assembleMotion({ start: "2026-11-21", endExclusive: "2026-12-01" },
    { status: "fresh", readAt, data }, { status: "unavailable", readAt: null, data: null })); };
  for (let i = 0; i < 20; i++) { assembleSerialize(); serve(state, now); }
  console.log(JSON.stringify({ syntheticRuns: count, sourceBytes: bytes, fitsPrototypeCap: fits,
    assembleSerializeNodeCpuMsPerOp: elapsedCpu(assembleSerialize, n),
    preparedResponseNodeCpuMsPerOp: fits ? elapsedCpu(() => { serve(state, now); }, n) : null,
    iterations: n, node: process.versions.node }));
}
