// Build ONLY in a disposable clean source tree; no .env, .next or upload artifacts.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
const root = process.cwd(), directory = await mkdtemp(join(tmpdir(), 'motion-static-shell-'));
try {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const file of files) {
    if (file.startsWith('.env') || file.startsWith('.private/') || file.startsWith('experiments/') || file === 'MOTION_PROGRESS.md') continue;
    if (file.startsWith('.git/') || file.includes('../')) throw new Error('UNSAFE_SOURCE');
    await mkdir(dirname(join(directory, file)), { recursive: true });
    await cp(join(root, file), join(directory, file), { dereference: false });
  }
  await cp(join(root, 'node_modules'), join(directory, 'node_modules'), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
  const page = join(directory, 'src/app/motion/page.tsx');
  await writeFile(page, (await readFile(page, 'utf8')).replace('export const dynamic = "force-dynamic";', 'export const dynamic = "force-static";'));
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { cwd: directory,
      env: { PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR,
        NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', CI: '1' }, stdio: 'inherit' });
    child.on('error', reject); child.on('exit', resolve);
  });
  assert.equal(code, 0);
  const manifest = JSON.parse(await readFile(join(directory, '.next/prerender-manifest.json'), 'utf8'));
  assert.ok(manifest.routes['/motion']);
  const html = await readFile(join(directory, '.next/server/app/motion.html'), 'utf8');
  assert.match(html, /noindex/); assert.match(html, /Live/); assert.match(html, /Loading activity history/);
  assert.ok(await readFile(join(directory, '.next/server/app/motion.rsc'), 'utf8'));
  console.log('Clean isolated Next build: Motion prerendered HTML + RSC, noindex, Live and loading shell verified. No data bindings or active .next writes. Browser hydration/navigation and Cloudflare headers remain unverified.');
} finally { await rm(directory, { recursive: true, force: true }); }
