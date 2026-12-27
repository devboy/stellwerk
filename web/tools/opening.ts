/**
 * Measures the opening flight in a headless Chrome and prints its worst frame:
 *
 *   node --experimental-strip-types web/tools/opening.ts [url] [--4k] [--slow] [--software] [--why]
 *
 * Every run visits twice in one browser, cold and then warm. `--slow` throttles the processor to a quarter, `--software`
 * draws without the graphics card, as a machine that has none would, and `--why` names what took long in the frames
 * over the budget. A headless browser draws at 60 Hz only; whether a 120 Hz screen would keep up shows in the script
 * time of the busiest frame, which has 8 ms there.
 */
import { chromium, type BrowserContext, type Page } from 'playwright-core';

const url = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'https://devboy.github.io/stellwerk/';
const has = (flag: string) => process.argv.includes(flag);
const viewport = has('--4k') ? { width: 3840, height: 2160 } : { width: 1440, height: 900 };
/** A frame at 60 Hz, with the leeway of the browser's clock. */
const BUDGET_MS = 20;

type Frame = { at: number; ms: number };
type Visit = { picture: number; start: number; frames: Frame[]; busiest: number };

/** Runs in the page before anything else: notes each frame of the flight. */
function watch() {
  const seen = { picture: 0, start: 0, end: 0, frames: [] as Frame[], busiest: 0 };
  const request = window.requestAnimationFrame.bind(window),
    spent = new Map<number, number>();
  window.requestAnimationFrame = callback =>
    request(now => {
      const began = performance.now();
      callback(now);
      if (!seen.start || seen.end) return;
      spent.set(now, (spent.get(now) ?? 0) + performance.now() - began);
      seen.busiest = Math.max(seen.busiest, spent.get(now)!);
    });
  Object.assign(window, { opening: seen });
  let last = 0;
  const frame = (now: number) => {
    const flying = document.documentElement?.hasAttribute('data-arriving');
    seen.picture ||= document.querySelector('.rack3d-layer--shown') ? now : 0;
    if (flying && seen.picture && !seen.start) {
      seen.start = now;
      performance.mark('flight-start');
    } else if (seen.start && !seen.end) {
      seen.frames.push({ at: now, ms: now - last });
      if (!flying) {
        seen.end = now;
        performance.mark('flight-end');
      }
    }
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

type Event = { name: string; ph: string; ts: number; dur?: number; pid: number; tid: number; args?: unknown };

/** The longest pieces of work, by name, inside the frames over the budget. */
function reasons(events: Event[], visit: Visit) {
  const mark = events.find(event => event.name === 'flight-start');
  if (!mark) return [];
  const long = visit.frames.filter(frame => frame.ms > BUDGET_MS);
  return long.map(frame => {
    const to = mark.ts + (frame.at - visit.start) * 1000,
      from = to - frame.ms * 1000,
      spent = new Map<string, number>();
    for (const event of events) {
      if (event.ph !== 'X' || !event.dur || event.ts + event.dur < from || event.ts > to) continue;
      const ms = (Math.min(to, event.ts + event.dur) - Math.max(from, event.ts)) / 1000;
      const data = (event.args as { data?: { functionName?: string; url?: string; lineNumber?: number } })?.data;
      const name = data?.functionName
        ? `${event.name} ${data.functionName} ${data.url?.split('/').pop()}:${data.lineNumber}`
        : event.name;
      if (ms > 2) spent.set(name, (spent.get(name) ?? 0) + ms);
    }
    const top = [...spent].sort((a, b) => b[1] - a[1]).slice(0, 7);
    return `  +${Math.round(frame.at - visit.start)} ms took ${Math.round(frame.ms)} ms: ${top
      .map(([name, ms]) => `${name} ${Math.round(ms)}`)
      .join(', ')}`;
  });
}

async function visit(context: BrowserContext, page: Page, label: string) {
  const browser = context.browser();
  if (has('--why'))
    await browser!.startTracing(page, {
      categories: ['devtools.timeline', 'v8.execute', 'v8', 'blink.user_timing', 'toplevel', 'gpu'],
    });
  await page.goto(url);
  await page.waitForFunction('window.opening?.end > 0', undefined, { timeout: 180_000 });
  const seen = (await page.evaluate('window.opening')) as Visit;
  const times = seen.frames.map(frame => frame.ms).sort((a, b) => a - b);
  const flown = seen.frames.at(-1)!.at - seen.start;
  console.log(
    `${label}: first picture ${Math.round(seen.picture)} ms, flight starts ${Math.round(seen.start)} ms and takes ` +
      `${Math.round(flown)} ms; ${times.length} frames, median ${times[times.length >> 1]!.toFixed(1)}, ` +
      `worst ${times.at(-1)!.toFixed(1)} ms, ${times.filter(ms => ms > BUDGET_MS).length} over ${BUDGET_MS} ms; busiest script ${seen.busiest.toFixed(1)} ms`,
  );
  if (has('--why')) {
    const trace = JSON.parse((await browser!.stopTracing()).toString()) as { traceEvents: Event[] };
    for (const line of reasons(trace.traceEvents, seen)) console.log(line);
  }
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: has('--software')
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const context = await browser.newContext({ viewport, bypassCSP: true });
  await context.addInitScript(watch);
  // Without a graphics card the app opens in 2D until someone asks for 3D all the same, as is done here.
  if (has('--software')) await context.addInitScript(() => window.localStorage.setItem('stellwerk.slow3D', 'true'));
  for (const label of ['cold', 'warm']) {
    const page = await context.newPage();
    if (has('--slow')) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await visit(context, page, label);
    await page.close();
  }
} finally {
  await browser.close();
}
