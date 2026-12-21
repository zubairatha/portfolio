// Live public dashboard checks; keep health payloads and credentials in memory.
import assert from 'node:assert/strict';
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd());
const base = process.env.MOTION_HOSTED_URL;
assert.ok(base && (base === 'https://zubairatha.com' || base === 'https://zubairatha.zubair-atha09.workers.dev'),'Set the approved production Worker URL');
const token = process.env.MOTION_READ_TOKEN;
assert.ok(token?.length >= 32,'Configure admin token locally');
const wearableCheckpoint=now=>{
  const cycle=14_400_000,first=Math.floor((now-1_200_000)/cycle)*cycle+1_200_000;
  return first+Math.min(3,Math.floor((now-first)/300_000))*300_000;
};
const read = async path => {
  const response = await fetch(`${base}${path}`,{signal:AbortSignal.timeout(40_000)});
  assert.equal(response.status,200,`Hosted status for ${path}`);
  assert.equal(response.headers.get('cache-control'),'no-store');
  return response.json();
};
const clear = async source => {
  const response = await fetch(`${base}/api/motion/revalidate?source=${source}`,{
    method:'POST',headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(20_000),
  });
  assert.equal(response.status,200,'Protected source invalidation');
};
for(const path of ['/','/work/','/motion/','/blog/','/blog/retrieval1/','/blog/zelo/','/projects/','/frames/','/frames/fall-2025/']) {
  const response=await fetch(`${base}${path}`,{signal:AbortSignal.timeout(30_000)});
  assert.equal(response.status,200,`Portfolio route ${path}`);
  const html=await response.text();
  for(const key of ['MOTION_READ_TOKEN','MOTION_WEARABLE_DATABASE_URL','MOTION_STRENGTH_DATABASE_URL'])if(process.env[key])assert.ok(!html.includes(process.env[key]),'Credential-free HTML');
  if(path==='/blog/') { assert.ok(html.includes('retrieval1') && html.includes('zelo'),'Prerendered blog entries preserved'); }
  if(path==='/motion/') {
    assert.match(html,/Fitbit Air/);
    const script=html.match(/src="([^\"]*\/_next\/static\/[^\"]+\.js)"/);
    assert.ok(script,'Client script emitted');
    assert.equal((await fetch(new URL(script[1],base))).status,200,'Hosted client asset');
  }
}
const experience = await fetch(`${base}/experience/?legacy=1`,{redirect:'manual',signal:AbortSignal.timeout(30_000)});
assert.equal(experience.status,308,'Legacy Experience URL redirects permanently');
const workUrl = new URL(experience.headers.get('location'),base);
assert.equal(workUrl.pathname,'/work/');
assert.equal(workUrl.search,'?legacy=1');
assert.equal((await fetch(`${base}/about/`,{signal:AbortSignal.timeout(30_000)})).status,404,'Retired About page stays removed');
assert.equal((await fetch(`${base}/api/motion/revalidate?source=strength`,{method:'POST'})).status,401);
assert.equal((await fetch(`${base}/api/motion?start=invalid`)).status,400);
await clear('wearable');await clear('strength');
const first=await read('/api/motion/');
assert.equal(first.wearable.status,'fresh');assert.equal(first.strength.status,'fresh');
const second=await read('/api/motion/');
assert.equal(second.wearable.readAt,first.wearable.readAt);assert.equal(second.strength.readAt,first.strength.readAt);
await clear('strength');
const third=await read('/api/motion/');
assert.equal(third.wearable.readAt,first.wearable.readAt);assert.notEqual(third.strength.readAt,first.strength.readAt);
const history=await read('/api/motion/history/');
assert.equal(history.historyComplete.wearable,true);assert.equal(history.historyComplete.strength,true);
console.log('Hosted portfolio/routes/assets, fresh live sources, complete history, cache reuse, independent protected invalidation, anonymous rejection and range validation passed.');
if(process.argv.includes('--expiry')) {
  console.log('Checking hosted 15-minute strength expiry; this opt-in check waits about 15.5 minutes.');
  for(let i=0;i<29;i++)await new Promise(resolve=>setTimeout(resolve,32_000));
  const refreshed=await read('/api/motion/');
  if(wearableCheckpoint(Date.now())>wearableCheckpoint(Date.parse(third.wearable.readAt))) {
    assert.notEqual(refreshed.wearable.readAt,third.wearable.readAt,'A new wearable checkpoint must refresh');
  } else assert.equal(refreshed.wearable.readAt,third.wearable.readAt);
  assert.notEqual(refreshed.strength.readAt,third.strength.readAt);
  assert.equal(refreshed.strength.status,'fresh');
  console.log('Hosted 15-minute strength expiry passed; wearable followed its independent checkpoint policy.');
}
if(process.argv.includes('--schedule')) {
  // Keep payloads in memory. Prove reuse beyond the old 300s TTL outside a
  // checkpoint transition; a transition is reported as inconclusive, never a pass.
  const baseline=await read('/api/motion/');
  const bucket=wearableCheckpoint(Date.now());
  console.log('Checking hosted wearable reuse beyond five minutes; source payloads remain in memory.');
  for(let i=0;i<11;i++)await new Promise(resolve=>setTimeout(resolve,28_000));
  assert.equal(wearableCheckpoint(Date.now()),bucket,'Checkpoint changed: rerun the long-reuse check outside a refresh window');
  const later=await read('/api/motion/');
  assert.equal(later.wearable.readAt,baseline.wearable.readAt,'Schedule mode must reuse wearable beyond the original 300s TTL');
  const strengthAge=Date.now()-Date.parse(baseline.strength.readAt);
  if(strengthAge<900_000)assert.equal(later.strength.readAt,baseline.strength.readAt,'Strength must reuse data within its 15-minute TTL');
  else assert.notEqual(later.strength.readAt,baseline.strength.readAt,'Strength must refresh after its independent 15-minute TTL');
  console.log('Hosted wearable reused its original successful read beyond five minutes; strength followed its independent 15-minute TTL.');
}
