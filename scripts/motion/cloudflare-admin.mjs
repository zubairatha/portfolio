// Run with Node >=22 and an authenticated Wrangler config. Never pass secrets in argv.
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import nextEnv from '@next/env';
if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Use Node >=22.12 for Cloudflare tooling (Node 24 LTS recommended)');
process.umask(0o077);
const action = process.argv[2];
const checkedOutBranch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
// Workers Builds checks out a commit directly; its injected branch identifies the push.
const branch = checkedOutBranch || (process.env.WORKERS_CI === '1' ? process.env.WORKERS_CI_BRANCH : '');
if (!['main', 'feature/motion-phase-5-data-access-design', 'feature/motion-dashboard'].includes(branch)) throw Error('DEPLOY_BRANCH_REQUIRED');
if (['deploy', 'secrets'].includes(action) && branch !== 'main') throw Error('PRODUCTION_WORKER_REQUIRES_MAIN');
const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'));
const routes = config.routes ?? [];
const productionRoute = routes.length === 1 && routes[0].pattern === 'zubairatha.com/*' &&
  routes[0].zone_id === '02dd11a76eb2632046bd526ee3863f75' && !routes[0].custom_domain;
if (config.account_id !== '187539e0497672269e1876abf51631e2' || config.name !== 'zubairatha' ||
    (branch === 'main' ? !productionRoute : routes.length !== 0) || !config.workers_dev) throw Error('VERIFIED_WORKER_AND_ROUTES_REQUIRED');
const args = { identity: ['whoami', '--json'], check: ['deploy', '--dry-run', '--outdir', '.private/cloudflare/bundle', '--minify'], deploy: ['deploy', '--minify'], secrets: ['secret', 'bulk'] }[action];
if (!args) throw Error('UNKNOWN_ACTION');
if (['deploy','secrets'].includes(action) && !['MOTION_WEARABLE_DB','MOTION_STRENGTH_DB'].every(name => config.hyperdrive?.some(item => item.binding === name && /^[a-f0-9]{32}$/.test(item.id)))) throw Error('VERIFIED_HYPERDRIVE_BINDINGS_REQUIRED');
await mkdir('.private/cloudflare/logs', { recursive: true, mode: 0o700 });
let input;
if (action === 'secrets') {
  nextEnv.loadEnvConfig(process.cwd());
  const secrets = {};
  for (const key of ['MOTION_READ_TOKEN']) {
    if (!process.env[key]) throw Error('MISSING_SECRET');
    secrets[key] = process.env[key];
  }
  input = JSON.stringify(secrets);
}
const cliEnv = { ...process.env };
for (const key of ['MOTION_READ_TOKEN','MOTION_WEARABLE_DATABASE_URL','MOTION_STRENGTH_DATABASE_URL']) delete cliEnv[key];
const child = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args, '--config', 'wrangler.jsonc'], {
  env: { ...cliEnv, WRANGLER_LOG_PATH: resolve('.private/cloudflare/logs'), WRANGLER_LOG_SANITIZE: 'true', WRANGLER_SEND_METRICS: 'false', WRANGLER_SEND_ERROR_REPORTS: 'false' }, stdio: ['pipe','pipe','pipe'],
});
let output=''; child.stdout.on('data', b => output += b); child.stderr.on('data', b => output += b);
child.stdin.end(input);
child.on('close', code => {
  if (action === 'identity' && !code) console.log('Authenticated Cloudflare account matches:', output.includes(config.account_id));
  else if (action === 'secrets') console.log('Worker secret upload exit:', code);
  else console.log(output.replace(/postgres(?:ql)?:\/\/[^\s]+/g, '[REDACTED]'));
  process.exitCode = code ?? 1;
});
