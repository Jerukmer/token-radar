// Headless screenshot via the Chrome DevTools Protocol, no dependencies.
//
//   node scripts/shoot.mjs <file-or-http url> <out.png> [--size 1440x1440]
//        [--eval "js to run before capture"] [--wait 600]
//
// Launches Chrome with a throwaway profile, drives one tab, writes a PNG.

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const url = args[0];
const out = args[1];
if (!url || !out) {
  console.error('usage: node scripts/shoot.mjs <url> <out.png> [--size WxH] [--eval js] [--wait ms]');
  process.exit(2);
}
const opt = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : fallback;
};
const [width, height] = opt('size', '1440x1440').split('x').map(Number);
const evalJs = opt('eval', '');
const waitMs = Number(opt('wait', '600'));

const chrome = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  join(process.env.LOCALAPPDATA ?? '', 'Google\\Chrome\\Application\\chrome.exe'),
].find((p) => p && existsSync(p));
if (!chrome) {
  console.error('chrome not found');
  process.exit(2);
}

const profile = mkdtempSync(join(tmpdir(), 'radar-shot-'));
const child = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--force-device-scale-factor=1',
    `--window-size=${width},${height}`,
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const portFile = join(profile, 'DevToolsActivePort');
let port = 0;
for (let i = 0; i < 100 && !port; i++) {
  await sleep(100);
  if (existsSync(portFile)) {
    const line = readFileSync(portFile, 'utf8').split('\n')[0].trim();
    if (line) port = Number(line);
  }
}
if (!port) {
  child.kill();
  console.error('devtools port never appeared');
  process.exit(1);
}

let target;
for (let i = 0; i < 20 && !target; i++) {
  const res = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (res.ok) target = await res.json();
  else await sleep(150);
}
if (!target) {
  child.kill();
  console.error('could not open a tab');
  process.exit(1);
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = () => reject(new Error('ws failed'));
});

let seq = 0;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  } else if (msg.method) {
    events.push(msg);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const waitEvent = async (method, timeout = 15000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const i = events.findIndex((e) => e.method === method);
    if (i >= 0) return events.splice(i, 1)[0];
    await sleep(50);
  }
  return null;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
await waitEvent('Page.loadEventFired');
await sleep(waitMs);
if (evalJs) {
  await send('Runtime.evaluate', { expression: evalJs, awaitPromise: true });
  await sleep(500);
}
const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log(`${out} ${width}x${height} ${(Buffer.from(shot.data, 'base64').length / 1024).toFixed(0)} KB`);
ws.close();
child.kill();
try {
  rmSync(profile, { recursive: true, force: true });
} catch {}
