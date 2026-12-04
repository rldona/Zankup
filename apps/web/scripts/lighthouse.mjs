/**
 * Lighthouse on the production build (docs/web-redesign.md, block 7): builds the app, serves it with
 * `vite preview` as the e2e tests do (playwright.config.ts), audits the sign-in page on a phone and
 * writes the report to lighthouse-report/ (ignored by git). `pnpm --filter @zankup/web lighthouse`;
 * `-- --skip-build` reuses dist/, and LIGHTHOUSE_URL audits another path, e.g. `/`.
 * Chrome: CHROME_PATH if set, else Playwright's Chromium (`pnpm exec playwright install chromium`).
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.LIGHTHOUSE_PORT ?? 4175);
const origin = `http://127.0.0.1:${port}`;
const path = process.env.LIGHTHOUSE_URL ?? '/sign-in';
const out = join(root, 'lighthouse-report');
const run = (command, args) => spawnSync(command, args, { cwd: root, stdio: 'inherit' });

if (!process.argv.includes('--skip-build') && run('corepack', ['pnpm', 'build']).status !== 0)
  process.exit(1);

// Vite itself, not through pnpm, so stopping it is quiet. Its output is left out: with no API behind
// the preview, every /api call logs a proxy error, and the sign-in page is all the audit needs.
const vite = join(root, 'node_modules', '.bin', 'vite');
const args = ['preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'];
const preview = spawn(vite, args, { cwd: root, stdio: 'ignore', detached: true });
const stop = () => {
  try {
    process.kill(-preview.pid);
  } catch {
    // Already gone.
  }
};
process.on('exit', stop);

/** Waits for the preview to answer, up to 30 s (`pnpm preview` shows why, if it does not). */
async function ready() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(origin)).ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The preview did not start on ${origin}`);
}

await ready();
if (!process.env.CHROME_PATH) process.env.CHROME_PATH = chromium.executablePath();
mkdirSync(out, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const result = run(join(root, 'node_modules', '.bin', 'lighthouse'), [
  `${origin}${path}`,
  '--form-factor=mobile',
  '--only-categories=performance,accessibility,best-practices',
  '--output=html',
  '--output=json',
  `--output-path=${join(out, stamp)}`,
  '--chrome-flags=--headless=new',
  '--quiet',
]);
console.log(`Lighthouse report: ${join(out, `${stamp}.report.html`)}`);
stop();
if (result.error) console.error(result.error);
process.exit(result.status ?? 1);
