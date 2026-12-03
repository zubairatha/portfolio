// Synthetic workerd/SQLite protocol test. No live readers, env files or deployment.
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions, Log, LogLevel } from 'miniflare';
const directory = await realpath(await mkdtemp(join(tmpdir(), 'motion-schedule-test-')));
let mf;
try {
  await build({ stdin: { contents: `export { MotionSourceCache } from ${JSON.stringify(resolve('cloudflare/source-cache.ts'))}; export default { fetch() { return new Response(null, {status:404}); } };`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'browser', outfile: join(directory, 'worker.js') });
  const start = async () => {
    mf = new Miniflare(convertV4MiniflareOptions({ name: 'motion-schedule-synthetic', scriptPath: join(directory, 'worker.js'), modulesRoot: directory,
      modules: true, compatibilityDate: '2026-11-29', durableObjects: { CACHE: { className: 'MotionSourceCache', useSQLite: true } },
      resourcePersistencePath: join(directory, 'storage'), cf: false, log: new Log(LogLevel.NONE) }));
    await mf.ready;
    const namespace = await mf.getDurableObjectNamespace('CACHE');
    const stub = namespace.get(namespace.idFromName('wearable'));
    return (action, body = {}, key = 'synthetic') => stub.fetch(`https://cache/scheduled/${action}?key=${key}`, { method: 'POST', body: JSON.stringify(body) });
  };
  let call = await start();
  const first = await (await call('claim')).json(); assert.equal(first.kind, 'load');
  assert.equal((await (await call('claim')).json()).kind, 'busy');
  const entry = { readAt: new Date(first.startedAt).toISOString(), data: { synthetic: [0, null] } };
  assert.equal((await call('complete', { token: first.token, entry })).status, 204);
  assert.equal((await call('complete', { token: first.token, entry })).status, 409);
  for (let i = 0; i < 20; i++) {
    const cached = await (await call('claim')).json(); assert.equal(cached.kind, 'hit'); assert.deepEqual(cached.entry, entry);
  }
  const failed = await (await call('claim', {}, 'cold')).json();
  assert.equal((await call('fail', { token: failed.token }, 'cold')).status, 204);
  await mf.dispose(); mf = null;
  call = await start();
  assert.deepEqual((await (await call('claim')).json()).entry, entry, 'SQLite survives runtime restart');
  assert.equal((await (await call('claim', {}, 'cold')).json()).kind, 'retry', 'Cooldown survives restart');
  const namespace = await mf.getDurableObjectNamespace('CACHE');
  const stub = namespace.get(namespace.idFromName('wearable'));
  const old = await (await call('claim', {}, 'inflight')).json();
  assert.equal((await stub.fetch('https://cache/clear', { method: 'POST' })).status, 204);
  assert.equal((await call('complete', { token: old.token, entry: { ...entry, readAt: new Date(old.startedAt).toISOString() } }, 'inflight')).status, 409);
  assert.equal((await (await call('claim')).json()).kind, 'load');
  console.log('Synthetic local workerd: shared lease, cache reuse, fenced writes/purge, SQLite restart and persistent failure cooldown passed. No database or charged CPU measurement.');
} finally { if (mf) await mf.dispose(); await rm(directory, { recursive: true, force: true }); }
