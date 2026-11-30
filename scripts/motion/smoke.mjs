import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';

async function check(configured) {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const token = randomBytes(32).toString('hex');
  const env = { ...process.env, MOTION_READ_TOKEN: configured ? token : '',
    MOTION_WEARABLE_DATABASE_URL: '', MOTION_STRENGTH_DATABASE_URL: '', NEXT_TELEMETRY_DISABLED: '1' };
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', data => { logs += data; });
  child.stderr.on('data', data => { logs += data; });
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: `Bearer ${token}` };
  try {
    let ready = false;
    for (let attempt = 0; attempt < 150; attempt++) {
      try { if ((await fetch(base)).status === 200) { ready = true; break; } } catch {}
      if (child.exitCode !== null) throw new Error('Production server exited before readiness');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, 'Production server readiness');
    const page = await fetch(`${base}/motion/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('cache-control'), /no-store/);
    const markup = await page.text();
    assert.ok(markup.includes('Personal activity / training log'));
    assert.ok(!markup.includes('A private field note.'));
    assert.ok(!markup.includes('Sign out'));
    assert.ok(!markup.includes('sessionExpiresAt'));
    assert.equal((await fetch(`${base}/api/motion?start=2026-02-30`)).status, 400);
    const unavailable = await fetch(`${base}/api/motion`);
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('cache-control'), 'no-store');
    const payload = await unavailable.json();
    assert.equal(payload.wearable.status, 'unavailable');
    assert.equal(payload.strength.status, 'unavailable');
    assert.equal(payload.running.knownDistanceMeters, null);
    assert.ok(!JSON.stringify(payload).includes('DATABASE_URL'));
    const history = await fetch(`${base}/api/motion/history/`);
    assert.equal(history.status, 503);
    assert.equal(history.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await history.json()).historyComplete, { wearable: false, strength: false });
    assert.equal((await fetch(`${base}/api/motion/history/?unexpected=1`)).status, 400);
    assert.equal((await fetch(`${base}/api/motion?start=2026-02-30`, { headers: { Authorization: 'Bearer incorrect' } })).status, 400);
    assert.equal((await fetch(`${base}/api/motion/revalidate?source=wearable`, { method: 'POST' })).status, configured ? 401 : 503);
    assert.equal((await fetch(`${base}/api/motion/revalidate?source=strength`, { method: 'POST', headers: { Authorization: 'Bearer incorrect' } })).status, configured ? 401 : 503);
    if (configured) {
      assert.equal((await fetch(`${base}/api/motion/revalidate?source=wrong`, { method: 'POST', headers })).status, 400);
      assert.equal((await fetch(`${base}/api/motion/revalidate?source=strength`, { method: 'POST', headers })).status, 200);
    }
    assert.ok(!logs.includes(token), 'Access credential must not appear in runtime logs');
  } finally {
    const closed = once(child, 'exit');
    child.kill('SIGTERM');
    await closed;
  }
}
await check(false);
await check(true);
console.log('Production HTTP smoke passed: anonymous dashboard/history reads, range validation, independent unavailable states, no-store headers and bearer-protected invalidation. No database credentials used.');
