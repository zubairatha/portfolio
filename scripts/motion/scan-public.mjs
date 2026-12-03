/** Compare public artifacts with configured secrets in memory; print status only. */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd());
const secrets = [process.env.MOTION_READ_TOKEN];
for (const name of ['MOTION_WEARABLE_DATABASE_URL', 'MOTION_STRENGTH_DATABASE_URL']) {
  const value = process.env[name];
  if (value) { secrets.push(value); const password = new URL(value).password; secrets.push(password, decodeURIComponent(password)); }
}
const needles = secrets.filter(secret => secret && secret.length >= 16).map(secret => Buffer.from(secret));
async function walk(directory, all) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isDirectory()) await walk(path, all);
    else if (all || /\.(html|rsc)$/.test(item.name)) {
      const bytes = await readFile(path);
      if (needles.some(secret => bytes.includes(secret))) throw new Error('PRIVATE_CREDENTIAL_IN_PUBLIC_ARTIFACT');
    }
  }
}
if (process.argv.includes('--cloudflare')) {
  await walk('.open-next', true);
  await walk('.private/cloudflare/bundle', true);
  console.log('All Cloudflare server and client artifacts passed configured credential scan.');
  process.exit(0);
}
const buildDirectory = process.env.MOTION_VERIFY === '1' ? '.next-motion-verify' : '.next';
await walk(join(buildDirectory, 'static'), true);
await walk(join(buildDirectory, 'server/app'), false);
console.log('Public client assets and prerendered HTML/RSC passed configured credential scan. No secret values printed.');
