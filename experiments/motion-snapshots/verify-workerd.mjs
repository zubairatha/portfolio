// Synthetic-only. No Wrangler profile, env files, database bindings or deployment.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions, Log, LogLevel } from 'miniflare';
const directory = await realpath(await mkdtemp(join(tmpdir(), 'motion-snapshots-workerd-')));
let mf;
try {
  await build({ entryPoints: ['experiments/motion-snapshots/worker.ts'], outfile: join(directory, 'worker.js'), bundle: true, format: 'esm', platform: 'browser', external: ['cloudflare:workers'] });
  await mkdir(join(directory, 'assets/motion'), { recursive: true });
  await writeFile(join(directory, 'assets/motion/index.html'), '<!doctype html><title>Synthetic shell</title>Static shell');
  await writeFile(join(directory, 'assets/expired-synthetic.json'), JSON.stringify({ readAt: '2000-01-01T00:00:00Z', data: { synthetic: [] } }));
  await writeFile(join(directory, 'assets/_headers'), '/motion/*\n  Cache-Control: private, no-store, max-age=0\n  X-Robots-Tag: noindex, nofollow\n');
  mf = new Miniflare(convertV4MiniflareOptions({ name: 'synthetic-motion-snapshots',
    scriptPath: join(directory, 'worker.js'), modulesRoot: directory, modules: true, compatibilityDate: '2026-11-29', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { SNAPSHOTS: { className: 'SyntheticSnapshots', useSQLite: true } },
    cf: false, log: new Log(LogLevel.NONE),
  }));
  await mf.ready;
  const namespace = await mf.getDurableObjectNamespace('SNAPSHOTS');
  const stub = namespace.get(namespace.idFromName('wearable'));
  const internal = async (path, body) => {
    const response = await stub.fetch(`https://private/${path}`, { method: 'POST', body: JSON.stringify(body) });
    assert.equal(response.status, 200); return response.json();
  };
  const url = 'http://localhost/motion-snapshots/wearable.json';
  assert.equal((await mf.dispatchFetch(url)).status, 503);
  await internal('notify', { event: 'one' });
  assert.equal(await internal('notify', { event: 'one' }), false);
  const old = await internal('begin', {});
  await internal('notify', { event: 'two' });
  const ticket = await internal('begin', {});
  const readAt = new Date().toISOString();
  const candidate = { ticket, source: 'wearable', data: { synthetic: [1, 2] }, readAt };
  assert.equal(await internal('publish', candidate), true);
  assert.equal(await internal('publish', candidate), false);
  assert.equal(await internal('publish', { ...candidate, ticket: old }), false);
  const expected = await (await mf.dispatchFetch(url)).text();
  for (let i = 0; i < 50; i++) {
    const response = await mf.dispatchFetch(url);
    assert.equal(response.status, 200); assert.equal(await response.text(), expected);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
  assert.equal((await mf.dispatchFetch('http://localhost/motion-snapshots/strength.json')).status, 503);
  assert.equal((await mf.dispatchFetch(url, { method: 'HEAD' })).status, 200);
  assert.equal(await (await mf.dispatchFetch(url, { method: 'HEAD' })).text(), '');
  assert.equal((await mf.dispatchFetch(url, { method: 'POST' })).status, 405);
  assert.equal((await mf.dispatchFetch('http://localhost/notify', { method: 'POST' })).status, 404);
  await mf.dispose();
  mf = new Miniflare(convertV4MiniflareOptions({ name: 'synthetic-static-shell',
    script: 'export default { fetch() { return new Response(null, {status: 404}); } };', modules: true,
    assets: { directory: join(directory, 'assets'), routerConfig: { has_user_worker: true } },
    cf: false, log: new Log(LogLevel.NONE),
  }));
  await mf.ready;
  const shell = await mf.dispatchFetch('http://localhost/motion/');
  assert.equal(shell.status, 200); assert.match(await shell.text(), /Static shell/);
  assert.match(shell.headers.get('cache-control'), /no-store/);
  assert.equal((await mf.dispatchFetch('http://localhost/motion', { redirect: 'manual' })).status, 307);
  assert.equal((await mf.dispatchFetch('http://localhost/expired-synthetic.json')).status, 200);
  console.log('Local workerd: bootstrap, atomic replacement, duplicate/superseded publication, independent failure, 50 identical reads, HEAD/method isolation, static shell headers and slash redirect passed. Static JSON serves an expired fixture (no server expiry gate). Charged CPU not measured.');
} finally { if (mf) await mf.dispose(); await rm(directory, { recursive: true, force: true }); }
