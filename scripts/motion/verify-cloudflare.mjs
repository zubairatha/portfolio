// Local workerd check uses no database credentials or personal records.
// Live Hyperdrive origin TLS and reads must be verified against the deployed Worker.
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions, Log, LogLevel } from 'miniflare';
const token = 'synthetic-worker-test-token-0123456789abcdef';
const mf = new Miniflare(convertV4MiniflareOptions({
  name: 'portfolio-motion-feature', scriptPath: '.private/cloudflare/bundle/worker.js', modules: true,
  compatibilityDate: '2026-11-29', compatibilityFlags: ['nodejs_compat','global_fetch_strictly_public'],
  assets: { directory: '.open-next/assets', binding: 'ASSETS', routerConfig: {has_user_worker:true} },
  durableObjects: { MOTION_SOURCE_CACHE: {className:'MotionSourceCache', useSQLite:true} },
  bindings: {MOTION_RUNTIME:'cloudflare',MOTION_CACHE_VERSION:'synthetic',MOTION_READ_TOKEN:token},
  cf:false, log:new Log(LogLevel.NONE),
}));
try {
  await mf.ready;
  const page = await mf.dispatchFetch('http://localhost/motion/');
  assert.equal(page.status,200,'Worker page must render'); await page.arrayBuffer();
  const response = await mf.dispatchFetch('http://localhost/api/motion/');
  assert.equal(response.status,503,'Absent sources must fail closed');
  const snapshot = await response.json();
  assert.equal(snapshot.wearable.status,'unavailable'); assert.equal(snapshot.strength.status,'unavailable');
  assert.equal((await mf.dispatchFetch('http://localhost/api/motion/revalidate?source=strength',{method:'POST'})).status,401);
  assert.equal((await mf.dispatchFetch('http://localhost/api/motion/revalidate?source=strength',{
    method:'POST',headers:{Authorization:`Bearer ${token}`},
  })).status,200,'Internal Durable Object binding must accept protected invalidation');
  console.log('Local workerd rendering, sanitized absent-source handling and protected Durable Object invalidation passed.');
} finally { await mf.dispose(); }
