import assert from 'node:assert/strict';
import test from 'node:test';
import type { FrameRate } from './pace.ts';
import { createPictureFrames } from './pictureFrames.ts';

/** A screen that refreshes at a given rate, and the pictures that something in constant movement gets on it. */
function onScreen(
  run: (screen: {
    show(hertz: number, seconds: number, late?: (refresh: number) => boolean): number[];
    frames: ReturnType<typeof createPictureFrames>;
  }) => void,
) {
  const before = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] as const;
  let asked: FrameRequestCallback | null = null,
    now = 1000;
  globalThis.requestAnimationFrame = callback => {
    asked = callback;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {
    asked = null;
  };
  try {
    const frames = createPictureFrames();
    run({
      frames,
      show(hertz, seconds, late = () => false) {
        const drawn: number[] = [],
          move = (at: number) => {
            drawn.push(at);
            id = frames.request(move);
          };
        let id = frames.request(move);
        for (let refresh = 0; refresh < hertz * seconds; refresh += 1) {
          now += 1000 / hertz + (refresh % 2 ? 0.2 : -0.2);
          if (late(refresh)) continue;
          const due = asked;
          asked = null;
          due?.(now);
        }
        frames.cancel(id);
        return drawn.slice(1).map((at, index) => at - drawn[index]!);
      },
    });
  } finally {
    [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = before;
  }
}
const allAbout = (gaps: readonly number[], expected: number) => {
  assert.ok(gaps.length > 5);
  for (const gap of gaps) assert.ok(Math.abs(gap - expected) < 1, `${gap} is not about ${expected}`);
};

test('steady pictures are evenly spaced on every screen, at 60 a second or the next whole step above', () => {
  for (const [hertz, pictures] of [
    [60, 60],
    [59.94, 59.94],
    [75, 75],
    [100, 100],
    [119.88, 59.94],
    [120, 60],
    [144, 72],
    [165, 82.5],
    [240, 60],
  ] as const)
    onScreen(({ show }) => {
      show(hertz, 0.5);
      allAbout(show(hertz, 1), 1000 / pictures);
    });
});

test('as fast as possible takes every refresh', () =>
  onScreen(({ show, frames }) => {
    frames.setRate('fastest' satisfies FrameRate);
    allAbout(show(120, 1), 1000 / 120);
  }));

test('a window that moves to another screen stays even', () =>
  onScreen(({ show }) => {
    allAbout(show(120, 1), 1000 / 60);
    allAbout(show(60, 1), 1000 / 60);
    allAbout(show(120, 1), 1000 / 60);
    show(144, 0.5);
    allAbout(show(144, 1), 1000 / 72);
  }));

test('after late refreshes the pictures are a whole step apart again', () =>
  onScreen(({ show }) => {
    show(120, 0.5);
    const gaps = show(120, 1, refresh => refresh >= 40 && refresh < 43);
    assert.ok(gaps.filter(gap => Math.abs(gap - 1000 / 60) > 1).length <= 1);
  }));

test('everything that waits comes with the same picture, and nothing runs at rest', () =>
  onScreen(({ show, frames }) => {
    show(120, 0.5);
    const at: number[] = [];
    frames.request(now => at.push(now));
    const cancelled = frames.request(() => at.push(NaN));
    frames.request(now => at.push(now));
    frames.cancel(cancelled);
    show(120, 0.1);
    assert.equal(at.length, 2);
    assert.equal(at[0], at[1]);
  }));

test('once a busy computer keeps up again, the pictures are at their usual pace at once', () =>
  onScreen(({ show }) => {
    show(120, 0.5);
    show(120, 1, refresh => refresh % 4 !== 0);
    allAbout(show(120, 1).slice(1), 1000 / 60);
  }));
