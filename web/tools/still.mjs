// node web/tools/still.mjs <built site> <out.webp>: the first moment of the arrival, as the page without a server shows it while it loads.
// The site has to be built for the root path. `make still` does all of it. CHROME names another Chrome than the usual one.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SEEN = { width: 1600, height: 900 },
  KEPT = { width: 1280, height: 720 },
  MOST_BYTES = 60_000;
/** Soft, so that nothing in it looks as if it could be touched; a little brighter, as the light has come up by the time it gives way. */
const SOFT = 'blur(2.5px) brightness(2)',
  OVER_PX = 8;
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const [site, out] = process.argv.slice(2);
if (!site || !out) throw new Error('usage: node web/tools/still.mjs <built site> <out.webp>');

/** Holds the app's clock at the moment the arrival begins, while all of the room still comes in. */
const HOLD = `{ const frame = window.requestAnimationFrame.bind(window); let held;
  window.requestAnimationFrame = callback => frame(now => { if (document.documentElement.hasAttribute('data-arriving')) held ??= now; callback(held ?? now); }); }`;

const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://site').pathname);
  const file = resolve(site, `.${path.endsWith('/') ? `${path}index.html` : path}`);
  if (!file.startsWith(resolve(site)) || !existsSync(file)) {
    response.writeHead(404).end();
    return;
  }
  response
    .writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    .end(readFileSync(file));
});
await new Promise(listening => server.listen(0, '127.0.0.1', listening));

const profile = mkdtempSync(join(tmpdir(), 'stellwerk-still-'));
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
    '--no-first-run',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
const closed = new Promise(done => chrome.once('exit', done));
try {
  const portFile = join(profile, 'DevToolsActivePort');
  while (!existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n')) await sleep(100);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(({ type }) => type === 'page');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((open, failed) => {
    socket.onopen = open;
    socket.onerror = failed;
  });
  let sent = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    if (!id) return;
    const [done, failed] = waiting.get(id);
    waiting.delete(id);
    if (error) failed(new Error(error.message));
    else done(result);
  };
  const send = (method, params = {}) =>
    new Promise((done, failed) => {
      waiting.set(++sent, [done, failed]);
      socket.send(JSON.stringify({ id: sent, method, params }));
    });
  const evaluate = async expression =>
    (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { ...SEEN, deviceScaleFactor: 1, mobile: false });
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: HOLD });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  const until = Date.now() + 90_000;
  while (
    !(await evaluate(`document.documentElement.hasAttribute('data-arriving') && !document.getElementById('start')`))
  ) {
    if (Date.now() > until) throw new Error('the 3D view did not open');
    await sleep(100);
  }
  // The floor, the rug and the plants follow the first picture.
  await sleep(8000);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });

  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await send('Page.navigate', { url: 'about:blank' });
  const picture = await evaluate(`new Promise((done, failed) => {
    const image = new Image();
    image.onerror = failed;
    image.onload = () => {
      const canvas = Object.assign(document.createElement('canvas'), ${JSON.stringify(KEPT)}), to = canvas.getContext('2d'), over = ${OVER_PX};
      to.filter = '${SOFT}';
      // Drawn past the edges, which would otherwise blur into nothing.
      to.drawImage(image, -over, -over, canvas.width + 2 * over, canvas.height + 2 * over);
      for (let quality = 0.86; quality > 0.2; quality -= 0.04) {
        const data = canvas.toDataURL('image/webp', quality).split(',')[1];
        if (data.length * 0.75 <= ${MOST_BYTES}) { done(data); return; }
      }
      failed(new Error('too large at any quality'));
    };
    image.src = 'data:image/png;base64,${data}';
  })`);
  writeFileSync(out, Buffer.from(picture, 'base64'));
  console.log(`${out}: ${(Buffer.byteLength(picture, 'base64') / 1000).toFixed(1)} KB`);
  socket.close();
} finally {
  chrome.kill();
  await closed;
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
