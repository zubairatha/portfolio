/** Serialized UTF-8 JSON limit per entry, including its metadata (decimal MB). */
export const MAX_CACHE_ENTRY_BYTES = 2_000_000;

export function cacheEntryFits(entry: unknown): boolean {
  return new TextEncoder().encode(JSON.stringify(entry)).byteLength <= MAX_CACHE_ENTRY_BYTES;
}
