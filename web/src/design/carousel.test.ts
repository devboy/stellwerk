import assert from 'node:assert/strict';
import test from 'node:test';
import { createCarousel, GAP_MM, REACH, type Carousel, type CarouselEntry, type CarouselItem } from './carousel.ts';

const FRAME = 1 / 60,
  HP = 5.08;
/** Repeatable, so that a failure can be looked at again. */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const row = (count: number): CarouselEntry[] =>
  Array.from({ length: count }, (_, index) => ({ key: `m${index}`, width: HP * [4, 8, 14, 56, 12][index % 5]! }));
const live = (carousel: Carousel) =>
  carousel
    .items()
    .filter(item => !item.leaving)
    .sort((a, b) => a.at - b.at);
const run = (carousel: Carousel, frames: number, animated = true, seen?: () => void) => {
  for (let frame = 0; frame < frames; frame += 1) {
    carousel.step(FRAME, animated);
    seen?.();
  }
};
const numberOf = ({ key }: CarouselItem) => Number(key.slice(1));

/** Left to right is the order of the list, and no panel reaches into the next. */
function assertRow(carousel: Carousel, order: (key: string) => number, when: string) {
  const items = live(carousel);
  items.slice(1).forEach((item, at) => {
    const left = items[at]!;
    assert.ok(order(left.key) < order(item.key), `${when}: ${left.key} stands left of ${item.key}`);
    assert.ok(
      item.at - left.at >= (left.width * left.presence + item.width * item.presence) / 2 - 0.01,
      `${when}: ${left.key} and ${item.key} run into each other`,
    );
  });
}

function opened(count: number, aim = 'm0'): Carousel {
  const carousel = createCarousel();
  carousel.list(row(count), aim);
  run(carousel, 40);
  return carousel;
}

test('at rest the chosen one is in the middle and its neighbours stand beside it at their widths', () => {
  const entries = row(30),
    carousel = opened(30, 'm12'),
    items = live(carousel);
  const chosen = items.find(({ key }) => key === 'm12')!;
  assert.ok(Math.abs(chosen.at) < 0.01 && Math.abs(chosen.slots) < 1e-6);
  assert.deepEqual(
    items.map(numberOf),
    Array.from({ length: 2 * REACH + 1 }, (_, index) => 12 - REACH + index),
  );
  items
    .slice(1)
    .forEach((item, at) =>
      assert.ok(Math.abs(item.at - items[at]!.at - (item.width + items[at]!.width) / 2 - GAP_MM) < 0.01),
    );
  assert.ok(items.every(item => item.presence === 1 && entries.some(({ key }) => key === item.key)));
});

test('order and distances never break while the aim jumps about', () => {
  const carousel = opened(151),
    next = random(3);
  for (let change = 0; change < 500; change += 1) {
    carousel.aim(`m${Math.floor(next() * 151)}`);
    run(carousel, 1 + Math.floor(next() * 4), true, () =>
      assertRow(carousel, key => Number(key.slice(1)), `change ${change}`),
    );
  }
});

test('changing the target 500 times ends exactly on the last one', () => {
  const carousel = opened(151),
    next = random(11);
  let last = 'm0';
  for (let change = 0; change < 500; change += 1) {
    last = `m${Math.floor(next() * 151)}`;
    carousel.aim(last);
    run(carousel, 1);
  }
  run(carousel, 90);
  const chosen = live(carousel).find(({ key }) => key === last)!;
  assert.equal(chosen.at, 0);
  assert.equal(carousel.chosen(), last);
  assert.equal(carousel.step(FRAME, true), false, 'and then it rests');
});

test('a new target moves nothing by itself and keeps the speed', () => {
  const carousel = createCarousel(),
    next = random(5);
  // Alike in width and close together, so that everything stays in view and only the spring moves it.
  carousel.list(
    Array.from({ length: 9 }, (_, index) => ({ key: `m${index}`, width: 40 })),
    'm4',
  );
  run(carousel, 40);
  const where = () => live(carousel).find(({ key }) => key === 'm4')!.at;
  let at = where(),
    step = 0;
  for (let frame = 0; frame < 900; frame += 1) {
    if (frame % 7 === 0) {
      carousel.aim(`m${2 + Math.floor(next() * 5)}`);
      assert.ok(Math.abs(where() - at) < 1e-6, `frame ${frame}: it jumped`);
    }
    carousel.step(FRAME, true);
    const now = where() - at;
    // Pulled over four places at the most, the spring can't change the step from one frame to the next by more than this.
    assert.ok(Math.abs(now - step) < 30, `frame ${frame}: the speed jumped from ${step} to ${now} mm per frame`);
    at += now;
    step = now;
  }
});

test('a far jump takes about as long as a near one, and leaves out what lies between', () => {
  const frames = (from: number, to: number) => {
    const carousel = opened(151, `m${from}`);
    carousel.aim(`m${to}`);
    let count = 0;
    // Until it is as good as there.
    while (Math.abs(live(carousel).find(({ key }) => key === `m${to}`)?.at ?? Infinity) > 12) {
      carousel.step(FRAME, true);
      count += 1;
    }
    return count;
  };
  const near = frames(20, 24),
    far = frames(20, 140);
  assert.ok(far <= near * 1.4, `${far} frames against ${near}`);
  assert.ok(far * FRAME < 0.45, `${far} frames`);
  const carousel = opened(151, 'm20');
  carousel.aim('m140');
  carousel.step(FRAME, false === false);
  const travel = live(carousel).at(-1)!.at;
  assert.ok(travel < (2 * REACH + 2) * (56 * HP + GAP_MM), `${travel} mm to go`);
});

test('it settles within about a third of a second once the aim rests', () => {
  const carousel = opened(40);
  carousel.aim('m6');
  run(carousel, 20);
  assert.ok(Math.abs(live(carousel).find(({ key }) => key === 'm6')!.at) < 12);
});

test('typing that reorders the list never makes two panels pass through each other', () => {
  const all = row(60),
    carousel = createCarousel(),
    next = random(17);
  carousel.list(all, 'm0');
  run(carousel, 30);
  let previous = new Map<string, number>();
  for (let letter = 0; letter < 200; letter += 1) {
    // A new ranking: some drop out, some come back, some swap places.
    const listed = all
      .filter(() => next() < 0.7)
      .map(entry => ({ entry, rank: Number(entry.key.slice(1)) + (next() < 0.2 ? next() * 30 : 0) }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ entry }) => entry);
    carousel.list(listed, listed[0]?.key ?? null);
    const order = new Map(listed.map(({ key }, index) => [key, index]));
    previous = new Map(live(carousel).map(item => [item.key, item.at]));
    run(carousel, 1 + Math.floor(next() * 6), true, () => {
      assertRow(carousel, key => order.get(key)!, `letter ${letter}`);
      const now = new Map(live(carousel).map(item => [item.key, item.at]));
      // Two that are on show from one frame to the next stay on their sides of each other.
      for (const [a, atA] of now)
        for (const [b, atB] of now)
          if (previous.has(a) && previous.has(b))
            assert.ok(
              (atA - atB) * (previous.get(a)! - previous.get(b)!) >= 0,
              `${a} and ${b} crossed at letter ${letter}`,
            );
      previous = now;
    });
    assert.ok(carousel.items().length <= 4 * REACH + 4, `${carousel.items().length} panels pile up`);
  }
});

test('the best result comes to the middle and whatever dropped out is gone', () => {
  const carousel = opened(30, 'm4');
  const results = [row(30)[21]!, row(30)[4]!, row(30)[5]!];
  carousel.list(results, 'm21');
  run(carousel, 90);
  assert.deepEqual(
    live(carousel).map(({ key }) => key),
    ['m21', 'm4', 'm5'],
  );
  assert.equal(carousel.items().length, 3);
  assert.equal(live(carousel)[0]!.at, 0);
});

test('every interruption ends with nothing on show that should not be', () => {
  const carousel = createCarousel(),
    next = random(23),
    all = row(80);
  for (let turn = 0; turn < 300; turn += 1) {
    const what = Math.floor(next() * 6);
    if (what === 0) carousel.close();
    else if (what === 1) carousel.list(all.slice(Math.floor(next() * 40), 40 + Math.floor(next() * 40)), 'm40');
    else if (what === 2) carousel.list([], null);
    else if (what === 3) carousel.aim(`m${Math.floor(next() * 80)}`);
    else if (what === 4) carousel.drag((next() - 0.5) * 900);
    else carousel.release((next() - 0.5) * 2000);
    run(carousel, Math.floor(next() * 8), next() < 0.9);
  }
  carousel.close();
  run(carousel, 20);
  assert.deepEqual(carousel.items(), []);
  assert.equal(carousel.active(), false);
  carousel.list(all, 'm7');
  run(carousel, 90);
  assert.equal(live(carousel).length, 2 * REACH + 1);
  assert.equal(carousel.items().length, 2 * REACH + 1);
});

test('the row opens from the middle outwards and closes where it is', () => {
  const carousel = createCarousel();
  carousel.list(row(30), 'm12');
  run(carousel, 11);
  const early = live(carousel),
    middle = early.find(({ key }) => key === 'm12')!;
  assert.ok(middle.presence > early[0]!.presence);
  run(carousel, 30);
  const places = live(carousel).map(({ at }) => at);
  carousel.close();
  run(carousel, 3);
  assert.deepEqual(
    live(carousel).map(({ at }) => at),
    places,
  );
  assert.ok(live(carousel).every(({ presence }) => presence < 1));
});

test('without animations everything happens at once', () => {
  const carousel = createCarousel();
  carousel.list(row(30), 'm3');
  carousel.step(FRAME, false);
  assert.ok(carousel.items().every(({ presence }) => presence === 1));
  carousel.aim('m20');
  carousel.step(FRAME, false);
  assert.equal(live(carousel).find(({ key }) => key === 'm20')!.at, 0);
  assert.equal(carousel.step(FRAME, false), false);
  carousel.close();
  carousel.step(FRAME, false);
  assert.equal(carousel.active(), false);
});

test('dragging moves the row with the hand and letting go settles on a panel', () => {
  const carousel = opened(40, 'm10');
  for (let frame = 0; frame < 20; frame += 1) {
    carousel.drag(40);
    run(carousel, 1);
  }
  const settled = carousel.release(400)!;
  assert.ok(Number(settled.slice(1)) > 10);
  run(carousel, 90);
  assert.equal(live(carousel).find(({ key }) => key === settled)!.at, 0);
});
