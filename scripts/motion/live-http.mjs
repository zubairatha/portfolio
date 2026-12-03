// Opt-in localhost verification with real restricted readers. Health payloads stay in memory.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import nextEnv from '@next/env';

process.umask(0o077);
nextEnv.loadEnvConfig(process.cwd());
const token = process.env.MOTION_READ_TOKEN;
assert.ok(token && process.env.MOTION_WEARABLE_DATABASE_URL && process.env.MOTION_STRENGTH_DATABASE_URL, 'Configure both restricted readers first');

async function check(disabled) {
  const socket = createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening');
  const port = socket.address().port; await new Promise(resolve => socket.close(resolve));
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
  if (disabled) env[`MOTION_${disabled.toUpperCase()}_DATABASE_URL`] = '';
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; child.stdout.on('data', b => { logs += b; }); child.stderr.on('data', b => { logs += b; });
  const base = `http://127.0.0.1:${port}`, headers = { Authorization: `Bearer ${token}` };
  try {
    let ready = false;
    for (let attempt = 0; attempt < 150; attempt++) {
      try { if ((await fetch(base)).status === 200) { ready = true; break; } } catch {}
      if (child.exitCode !== null) throw Error('Local production server exited');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready);
    assert.equal((await fetch(`${base}/motion/`)).status, 200);
    // Prior runs may legitimately leave stale Next entries. Start this fresh-read
    // test from deterministic local cache state; this never triggers ingestion.
    for (const source of ['wearable', 'strength']) {
      assert.equal((await fetch(`${base}/api/motion/revalidate?source=${source}`, { method: 'POST', headers })).status, 200);
    }
    const read = async () => {
      const response = await fetch(`${base}/api/motion`, { signal: AbortSignal.timeout(20_000) });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return response.json();
    };
    const first = await read();
    const historyResponse = await fetch(`${base}/api/motion/history/`, { signal: AbortSignal.timeout(35_000) });
    assert.equal(historyResponse.status, 200, 'History request status');
    const history = await historyResponse.json();
    assert.equal(history.historyComplete.wearable, disabled !== 'wearable', 'Wearable full-history availability');
    assert.equal(history.historyComplete.strength, disabled !== 'strength', 'Strength full-history availability');
    if (disabled) {
      assert.equal(first[disabled].status, 'unavailable');
      assert.equal(first[disabled === 'wearable' ? 'strength' : 'wearable'].status, 'fresh');
    } else {
      assert.equal(first.wearable.status, 'fresh'); assert.equal(first.strength.status, 'fresh');
      const second = await read();
      assert.equal(second.wearable.readAt, first.wearable.readAt);
      assert.equal(second.strength.readAt, first.strength.readAt);
      assert.equal((await fetch(`${base}/api/motion/revalidate?source=strength`, { method: 'POST', headers })).status, 200);
      const third = await read();
      assert.equal(third.wearable.readAt, first.wearable.readAt);
      assert.notEqual(third.strength.readAt, first.strength.readAt);
    }
    for (const credential of [token, process.env.MOTION_WEARABLE_DATABASE_URL, process.env.MOTION_STRENGTH_DATABASE_URL]) assert.ok(!logs.includes(credential));
    console.log(disabled ? `${disabled} disabled: other source stayed available` : 'Both live sources, anonymous dashboard reads, cache reuse and protected independent revalidation passed');
  } finally {
    const closed = once(child, 'exit'); child.kill('SIGTERM'); await closed;
  }
}
await check(null);
await check('wearable');
await check('strength');
console.log('Live localhost HTTP verification passed; no measurements, records or credentials printed.');
