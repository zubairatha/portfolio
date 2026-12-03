// Build from source only: local runtime secrets/cache never enter the upload artifact.
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Cloudflare tooling requires Node >=22.12 (Node 24 LTS recommended)');
process.umask(0o077);
const root = process.cwd();
const directory = await mkdtemp(join(tmpdir(), 'motion-cloudflare-build-'));
try {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const file of files) {
    if (file !== '.env.example' && (file.startsWith('.env') || file.startsWith('.private/') || file === 'MOTION_PROGRESS.md')) continue;
    if (file.startsWith('.git/') || file.includes('../')) throw new Error('UNSAFE_BUILD_SOURCE');
    await mkdir(dirname(join(directory, file)), { recursive: true });
    await cp(join(root, file), join(directory, file), { dereference: false });
  }
  // Standalone file tracing must see real paths inside the clean build root.
  await cp(join(root, 'node_modules'), join(directory, 'node_modules'), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
  const env = { PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`, HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR, LANG: process.env.LANG ?? 'en_US.UTF-8', CI: '1', NODE_ENV: 'production',
    MOTION_CLOUDFLARE_BUILD: '1', NEXT_TELEMETRY_DISABLED: '1', WRANGLER_SEND_METRICS: 'false', WRANGLER_SEND_ERROR_REPORTS: 'false' };
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(directory, 'node_modules/@opennextjs/cloudflare/dist/cli/index.js'), 'build'], { cwd: directory, env, stdio: 'inherit' });
    child.on('error', reject); child.on('exit', resolve);
  });
  if (code !== 0) throw new Error('CLOUDFLARE_BUILD_FAILED');
  // Populate prerender entries for the read-only static-assets cache before upload.
  await cp(join(directory, '.open-next/cache'), join(directory, '.open-next/assets/cdn-cgi/_next_cache'), { recursive: true });
  await rm(resolve(root, '.open-next'), { recursive: true, force: true });
  await cp(join(directory, '.open-next'), resolve(root, '.open-next'), { recursive: true });
  console.log('Cloudflare artifact prepared from source without local environment files or caches.');
} finally { await rm(directory, { recursive: true, force: true }); }
