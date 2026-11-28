/**
 * Checks that the dev build recovers when the WXT dev server starts after the extension:
 * loads dist/chrome-mv3-dev while no dev server runs, starts `wxt`, and waits for the
 * extension to register its content scripts (WXT only does that over the dev-server socket).
 *
 * Run: node scripts/check-dev-reconnect.mjs   (exits 1 if the scripts never get registered)
 */
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSION_PATH = path.join(ROOT, 'dist/chrome-mv3-dev');
const TIMEOUT_MS = 20_000;

const portInUse = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });

if (await portInUse(3000)) {
  console.error('Port 3000 is busy: stop the running dev server first.');
  process.exit(2);
}

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
});
const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
const registered = () =>
  worker.evaluate(async () =>
    (await chrome.scripting.getRegisteredContentScripts()).map((script) => script.id),
  );

console.log('Dev server off, registered content scripts:', await registered());

const server = spawn('npx', ['wxt'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((resolve) => {
  server.stdout.on('data', (chunk) => String(chunk).includes('Built extension') && resolve());
});
console.log('Dev server started.');

let scripts = [];
const deadline = Date.now() + TIMEOUT_MS;
while (Date.now() < deadline) {
  scripts = await registered();
  if (scripts.length > 0) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}

server.kill();
await context.close();
if (scripts.length > 0) {
  console.log('RECOVERED: registered', scripts);
} else {
  console.log(`NOT RECOVERED: no content scripts after ${TIMEOUT_MS / 1000}s`);
  process.exitCode = 1;
}
