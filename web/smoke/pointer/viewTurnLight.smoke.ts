// The turn between the flat view and 3D only ever brightens or only ever darkens: nothing pulses on the way.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

/** Frames of the turn, which lasts 0.7 s, and how many of them lie between two looks. */
const FRAMES = 48,
  EVERY = 2;
/** How far the mean brightness, of 255, may go back against its way: grain, not a pulse. */
const BACK = 1.5;

/** The page's animation clock, which can be stopped and then moved frame by frame. */
function stoppable() {
  const real = window.requestAnimationFrame.bind(window),
    now = performance.now.bind(performance);
  let held: FrameRequestCallback[] | null = null,
    clock = 0;
  window.requestAnimationFrame = callback => (held ? held.push(callback) : real(callback));
  performance.now = () => (held ? clock : now());
  Object.assign(window, {
    stopFrames: () => ((clock = now()), void (held = [])),
    runFrames: () => {
      const due = held!;
      held = null;
      due.forEach(real);
    },
    stepFrames: (frames: number) =>
      new Promise<void>(done => {
        for (let frame = 0; frame < frames; frame += 1) {
          const due = held!;
          held = [];
          clock += 1000 / 60;
          due.forEach(callback => callback(clock));
        }
        real(() => real(() => done()));
      }),
  });
}

type Clock = { stopFrames(): void; runFrames(): void; stepFrames(frames: number): Promise<void> };

/** The mean brightness of the picture between the bars. */
async function brightness(page: Page) {
  const { width, height } = page.viewportSize()!,
    shot = await page.screenshot({ clip: { x: 0, y: 60, width, height: height - 140 } });
  return page.evaluate(async png => {
    const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))])),
      canvas = new OffscreenCanvas(picture.width, picture.height),
      context = canvas.getContext('2d')!;
    context.drawImage(picture, 0, 0);
    const { data } = context.getImageData(0, 0, picture.width, picture.height);
    let sum = 0;
    for (let at = 0; at < data.length; at += 4)
      sum += 0.2126 * data[at]! + 0.7152 * data[at + 1]! + 0.0722 * data[at + 2]!;
    return sum / (data.length / 4);
  }, shot.toString('base64'));
}

/** How far the run ever goes back from the furthest it has come, on its way from the first to the last. */
function reversal(run: readonly number[]) {
  const way = Math.sign(run.at(-1)! - run[0]!);
  let furthest = -Infinity,
    back = 0;
  for (const value of run) {
    furthest = Math.max(furthest, way * value);
    back = Math.max(back, furthest - way * value);
  }
  return back;
}

scenario(
  'pointer: nothing pulses in the turn between the views',
  startServer,
  async (server, newProfile) => {
    // The light of the turn and the shadows of its lamp show with the room around the rack.
    const { page } = await newProfile({ view: '2D', studioEnvironment: true }),
      app = studio(page);
    await page.addInitScript(stoppable);
    await page.goto(server.url);
    await app.see2D();
    // Once into 3D and back as usual, so that everything the turn needs is there.
    await page.getByRole('radio', { name: '3D' }).click();
    await app.seeIn3D();
    await handIn3D(page).atRest();
    // The turn only moves with animations; all else is quicker without.
    await page.getByRole('button', { name: 'Display' }).click();
    await page.getByRole('switch', { name: 'Animations' }).click();
    await page.keyboard.press('Escape');

    for (const to of ['2D', '3D'] as const) {
      await page.evaluate(() => (window as unknown as Clock).stopFrames());
      await page.getByRole('radio', { name: to }).click();
      const run: number[] = [];
      for (let frame = 0; frame < FRAMES; frame += EVERY) {
        await page.evaluate(every => (window as unknown as Clock).stepFrames(every), EVERY);
        // The flat view is its own picture, which the last of 3D fades into.
        if (to === '2D' && !(await page.locator('.rack3d-layer--shown').count())) break;
        run.push(await brightness(page));
      }
      await page.evaluate(() => (window as unknown as Clock).runFrames());
      assert.ok(run.length > 8, `to ${to}: only ${run.length} frames of the turn were seen`);
      assert.ok(reversal(run) <= BACK, `to ${to}: the brightness goes back and forth: ${run.map(v => v.toFixed(1))}`);
      if (to === '2D') await app.see2D();
    }
  },
  'only chip',
);
