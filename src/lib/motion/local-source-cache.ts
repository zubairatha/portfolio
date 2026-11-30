import "server-only";
import { MotionSourceCache } from "../../../cloudflare/source-cache";
// Node development: process-local, bounded memory only. Hosted reads use SQLite DOs.
const values = new Map<string, unknown>();
let pending = Promise.resolve();
export const localWearableCache = new MotionSourceCache({ storage: {
  async get<T>(key: string) { return structuredClone(values.get(key)) as T | undefined; },
  async put(key: string, value: unknown) { values.set(key, structuredClone(value)); },
  async delete(keys: string | string[]) { for (const key of Array.isArray(keys) ? keys : [keys]) values.delete(key); },
  async deleteAll() { values.clear(); },
}, blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
  const result = pending.then(callback); pending = result.then(() => {}, () => {}); return result;
} });
