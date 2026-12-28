import type { Page } from 'playwright-core';

/** How time runs for the page. `live` as ever; `still` stands, though frames go on coming, so that loading does; `held` only goes on by `step`. */
type Mode = 'live' | 'still' | 'held';
type PageClock = { set(mode: Mode): void; step(ms: number): Promise<void> };

/**
 * Runs in the page before anything else and takes the place of its clock: frames, timers, the time of day, the
 * stamps of events and the animations of its styles. The app needs to know nothing of it.
 */
function installClock() {
  type Timer = { run: () => void; due: number; every: number | null };
  const real = {
    frame: window.requestAnimationFrame.bind(window),
    later: window.setTimeout.bind(window) as (run: () => void, ms: number) => number,
    now: performance.now.bind(performance),
  };
  const born = Date.now() - real.now(),
    timers = new Map<number, Timer>();
  let mode: Mode = 'live',
    behind = 0,
    stands = 0,
    frames = new Map<number, FrameRequestCallback>(),
    serial = 0,
    pumping = false;
  const now = () => (mode === 'live' ? real.now() - behind : stands);

  const failSafe = (run: () => void) => {
    try {
      run();
    } catch (error) {
      reportError(error);
    }
  };
  const runFrames = () => {
    const due = frames,
      at = now();
    frames = new Map();
    for (const run of due.values()) failSafe(() => run(at));
  };
  const pump = () => {
    pumping = false;
    if (mode === 'held') return;
    if (mode === 'still') moveStyles(0);
    runFrames();
    listen();
  };
  const listen = () => {
    if (pumping || mode === 'held' || !frames.size) return;
    pumping = true;
    real.frame(pump);
  };

  const runTimer = (id: number, timer: Timer) => {
    if (timer.every === null) timers.delete(id);
    else timer.due += Math.max(1, timer.every);
    failSafe(timer.run);
  };
  /** While time stands, what the page waits for to load still gets its timers. */
  const arm = (id: number, timer: Timer, ms: number) =>
    real.later(() => {
      if (mode === 'held' || timers.get(id) !== timer) return;
      runTimer(id, timer);
      if (timers.get(id) === timer) arm(id, timer, timer.every!);
    }, ms);
  const schedule = (handler: TimerHandler, ms: number | undefined, repeats: boolean, args: unknown[]) => {
    const wait = Math.max(0, Number(ms) || 0),
      id = ++serial,
      timer = {
        run: () => void (handler as (...given: unknown[]) => void)(...args),
        due: now() + wait,
        every: repeats ? wait : null,
      };
    timers.set(id, timer);
    if (mode !== 'held') arm(id, timer, wait);
    return id;
  };

  /** Those of the styles run by the browser's own clock, which cannot be replaced, so each is taken along by hand. */
  const taken = new WeakMap<Animation, number>();
  const moveStyles = (ms: number) => {
    for (const animation of document.getAnimations()) {
      if (animation.playState === 'finished') continue;
      const known = taken.get(animation),
        at = (known ?? 0) + (known === undefined ? 0 : ms),
        end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
      taken.set(animation, at);
      if (at >= end) animation.finish();
      else {
        animation.pause();
        animation.currentTime = at;
      }
    }
  };
  const freeStyles = () => {
    for (const animation of document.getAnimations()) if (animation.playState === 'paused') animation.play();
  };

  /** Lets everything that waits for nothing but its turn have it: promises, messages of the page to itself. */
  const turns = async () => {
    for (let turn = 0; turn < 3; turn += 1) await new Promise<void>(done => real.later(done, 0));
  };
  const set = (next: Mode) => {
    if (next === mode) return;
    if (mode === 'live') stands = now();
    else if (next === 'live') behind = real.now() - stands;
    const was = mode;
    mode = next;
    if (next === 'live') freeStyles();
    if (was === 'held') for (const [id, timer] of timers) arm(id, timer, Math.max(0, timer.due - stands));
    listen();
  };
  const step = async (ms: number) => {
    stands += ms;
    for (;;) {
      const [next] = [...timers].filter(([, { due }]) => due <= stands).sort((a, b) => a[1].due - b[1].due);
      if (!next) break;
      runTimer(...next);
    }
    runFrames();
    await turns();
    moveStyles(ms);
  };

  window.requestAnimationFrame = run => {
    frames.set(++serial, run);
    listen();
    return serial;
  };
  window.cancelAnimationFrame = id => void frames.delete(id);
  Object.assign(window, {
    setTimeout: (run: TimerHandler, ms?: number, ...args: unknown[]) => schedule(run, ms, false, args),
    setInterval: (run: TimerHandler, ms?: number, ...args: unknown[]) => schedule(run, ms, true, args),
    clearTimeout: (id?: number) => void timers.delete(id!),
    clearInterval: (id?: number) => void timers.delete(id!),
  });
  performance.now = now;
  // Events are stamped by the browser's own clock, by which the app tells a click from a press that was held.
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: now });
  Date.now = () => Math.round(born + now());
  (window as unknown as { __filmClock: PageClock }).__filmClock = { set, step };
}

const inPage = (page: Page) => ({
  set: (mode: Mode) =>
    page.evaluate(next => (window as unknown as { __filmClock: PageClock }).__filmClock.set(next), mode),
  step: (ms: number) => page.evaluate(by => (window as unknown as { __filmClock: PageClock }).__filmClock.step(by), ms),
});

export type Clock = ReturnType<typeof inPage>;

/** Puts the clock of a page into the hands of the film, from its first line on. */
export async function takeClock(page: Page): Promise<Clock> {
  await page.addInitScript(installClock);
  return inPage(page);
}
