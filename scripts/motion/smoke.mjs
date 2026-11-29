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
    const rejected = await fetch(`${base}/api/motion`);
    assert.equal(rejected.status, configured ? 401 : 503);
    assert.equal(rejected.headers.get('cache-control'), 'private, no-store');
    assert.ok(!(await rejected.text()).includes('calendar'));
    if (!configured) return;
    assert.equal((await fetch(`${base}/api/motion?start=2026-02-30`, { headers })).status, 400);
    assert.equal((await fetch(`${base}/api/motion?start=2026-11-20&endExclusive=2026-11-30`, { headers: { Authorization: 'Bearer incorrect' } })).status, 401);
    const unavailable = await fetch(`${base}/api/motion`, { headers });
    assert.equal(unavailable.status, 503);
    const payload = await unavailable.json();
    assert.equal(payload.wearable.status, 'unavailable');
    assert.equal(payload.strength.status, 'unavailable');
    assert.equal(payload.running.knownDistanceMeters, null);
    assert.ok(!JSON.stringify(payload).includes('DATABASE_URL'));
    assert.equal((await fetch(`${base}/api/motion/revalidate?source=wearable`, { method: 'POST' })).status, 401);
    assert.equal((await fetch(`${base}/api/motion/revalidate?source=wrong`, { method: 'POST', headers })).status, 400);
    assert.equal((await fetch(`${base}/api/motion/revalidate?source=strength`, { method: 'POST', headers })).status, 200);
    assert.ok(!logs.includes(token), 'Access credential must not appear in runtime logs');
  } finally {
    const closed = once(child, 'exit');
    child.kill('SIGTERM');
    await closed;
  }
}
await check(false);
await check(true);
console.log('Production HTTP smoke passed: public page, fail-closed authentication, range validation, independent unavailable states, private headers and protected invalidation. No database credentials used.');
