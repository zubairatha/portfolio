import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Existing prerendered portfolio routes use read-only build assets. Motion's
// request-driven source caches are separate from Next's ISR cache.
const config = defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
// Use Postgres.js’s Workers transport and async WebCrypto for Hyperdrive.
export default config;
