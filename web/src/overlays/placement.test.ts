import assert from 'node:assert/strict';
import test from 'node:test';
import { createArrangement, placeLabel, type Floating, type ScreenBox, type ScreenPoint } from './placement.ts';

const view = { left: 0, top: 0, right: 1000, bottom: 800 },
  tag = { width: 160, height: 26 };
const box = (left: number, top: number, right: number, bottom: number): ScreenBox => ({ left, top, right, bottom });
const boxOf = ({ left, top }: ScreenPoint, { width, height }: { width: number; height: number }) =>
  box(left, top, left + width, top + height);
const apart = (a: ScreenBox, b: ScreenBox) =>
  a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
const inView = ({ left, top, right, bottom }: ScreenBox) =>
  left >= 0 && top >= 0 && right <= view.right && bottom <= view.bottom;

/** What a menu about a cable is told: where that was taken, its ends, and what is between them. */
const cabled = (at: ScreenBox, ends: readonly ScreenBox[] = [], run: readonly ScreenPoint[] = [], room = view) => ({
  box: at,
  cable: { spot: { cable: 'c1', at, ends, run, jacks: [] }, room },
});

/** Everything placed, pairwise apart and inside the picture. */
function clear(floating: readonly Floating[], places: ReadonlyMap<string, ScreenPoint | null>) {
  const boxes = floating.flatMap(({ key, size }) => {
    const at = places.get(key);
    return at ? [{ key, box: boxOf(at, size) }] : [];
  });
  for (const [index, one] of boxes.entries()) {
    assert.ok(inView(one.box), `${one.key} leaves the picture: ${JSON.stringify(one.box)}`);
    for (const other of boxes.slice(index + 1))
      assert.ok(apart(one.box, other.box), `${one.key} lies on ${other.key}: ${JSON.stringify([one.box, other.box])}`);
  }
}

test('a label sits above what it names while there is room, and otherwise moves around it', () => {
  assert.deepEqual(placeLabel(box(300, 200, 420, 500), tag, view).at, { left: 300, top: 166 });
  assert.deepEqual(placeLabel(box(300, 10, 420, 500), tag, view).at, { left: 300, top: 508 });
  assert.deepEqual(placeLabel(box(300, 10, 420, 790), tag, view).at, { left: 428, top: 10 });
  assert.deepEqual(placeLabel(box(600, 10, 900, 790), tag, view).at, { left: 432, top: 10 });
});

test('a label stays in view wherever its box is', () => {
  for (const at of [
    box(-500, -400, -300, -100),
    box(1200, 300, 1400, 600),
    box(400, 900, 500, 1200),
    box(-100, -100, 1100, 900),
    box(950, 400, 1080, 700),
  ]) {
    assert.ok(inView(boxOf(placeLabel(at, tag, view).at, tag)), JSON.stringify(at));
  }
});

test('the title of a module, the name of a knob on it and its grip keep apart', () => {
  const floating: Floating[] = [
    { key: 'grip', as: 'module-grip', box: box(400, 200, 480, 420), size: { width: 48, height: 32 } },
    { key: 'title', as: 'label', box: box(400, 200, 480, 420), size: { width: 220, height: 26 } },
    { key: 'knob', as: 'label', box: box(410, 205, 438, 233), size: { width: 180, height: 26 } },
  ];
  clear(floating, createArrangement()(floating, view));
});

test('after plugging in, the name of the far plug stands clear of both grips and the menu', () => {
  const floating: Floating[] = [
    { key: 'from', as: 'plug-grip', box: box(330, 370, 356, 396), size: { width: 48, height: 32 } },
    { key: 'to', as: 'plug-grip', box: box(700, 300, 726, 326), size: { width: 48, height: 32 } },
    {
      key: 'menu',
      as: 'menu',
      of: 'c1',
      ...cabled(box(515, 325, 535, 345), [box(330, 370, 356, 396), box(700, 300, 726, 326)]),
      size: { width: 340, height: 190 },
    },
    { key: 'pointed', as: 'label', box: box(699, 299, 727, 327), size: { width: 380, height: 26 } },
  ];
  clear(floating, createArrangement()(floating, view));
});

test('two plugs close together get grips that do not cover each other', () => {
  const floating: Floating[] = ['from', 'to'].map((key, index) => ({
    key,
    as: 'plug-grip',
    box: box(500 + index * 20, 400, 520 + index * 20, 420),
    size: { width: 48, height: 32 },
  }));
  clear(floating, createArrangement()(floating, view));
});

test('a label keeps its side while the pointer moves, although another would now be first choice', () => {
  const arrange = createArrangement(),
    at = (top: number): Floating[] => [{ key: 'pointed', as: 'label', box: box(300, top, 320, top + 20), size: tag }];
  // Too close to the top, so it goes below.
  assert.equal(arrange(at(12), view).get('pointed')!.top, 40);
  // There would be room above again, but it stays below.
  assert.equal(arrange(at(200), view).get('pointed')!.top, 228);
});

test('what has no place is hidden and takes no room', () => {
  const floating: Floating[] = [
    { key: 'gone', as: 'module-grip', box: null, size: { width: 48, height: 32 } },
    { key: 'title', as: 'label', box: box(300, 200, 420, 500), size: tag },
  ];
  const places = createArrangement()(floating, view);
  assert.equal(places.get('gone'), null);
  assert.deepEqual(places.get('title'), { left: 300, top: 166 });
});

const menu = (of: string, at: ScreenBox | null, height = 190): Floating => ({
  key: 'menu',
  as: 'menu',
  of,
  ...(at ? cabled(at) : { box: at }),
  size: { width: 340, height },
});

test('an open menu stands where it opened, whatever moves, grows or comes to lie there', () => {
  const arrange = createArrangement(),
    opened = arrange([menu('c1', box(500, 300, 520, 320))], view).get('menu')!;
  const grip: Floating = {
    key: 'from',
    as: 'plug-grip',
    box: box(opened.left, opened.top, opened.left + 20, opened.top + 20),
    size: { width: 48, height: 32 },
  };
  for (const later of [
    [menu('c1', box(80, 600, 100, 620))],
    [menu('c1', null)],
    [menu('c1', box(500, 300, 520, 320), 240)],
    [grip, menu('c1', box(500, 300, 520, 320))],
  ]) {
    const places = arrange(later, view, [box(opened.left, opened.top, opened.left + 50, opened.top + 50)]);
    assert.deepEqual(places.get('menu'), opened);
  }
  // Another cable, or the same one chosen again, opens it anew.
  assert.notDeepEqual(arrange([menu('c2', box(80, 600, 100, 620))], view).get('menu'), opened);
  arrange([], view);
  assert.deepEqual(arrange([menu('c1', box(500, 300, 520, 320))], view).get('menu'), opened);
});

test('a menu that outgrows the picture goes up once and does not come down again', () => {
  const arrange = createArrangement(),
    at = box(500, 560, 520, 580),
    top = (height: number) => arrange([menu('c1', at, height)], view).get('menu')!.top;
  const opened = top(190),
    grown = top(640);
  assert.ok(grown < opened);
  assert.equal(top(190), grown);
});

test('a menu whose cable is out of sight waits to open', () => {
  const arrange = createArrangement();
  assert.equal(arrange([menu('c1', null)], view).get('menu'), null);
  assert.ok(arrange([menu('c1', box(500, 300, 520, 320))], view).get('menu'));
});

const plug = (left: number, top: number) => box(left - 20, top - 20, left + 20, top + 20),
  between = (from: ScreenBox, to: ScreenBox) =>
    Array.from({ length: 24 }, (_, index) => ({
      left: from.left + 20 + ((to.left - from.left) * index) / 23,
      top: from.top + 20 + ((to.top - from.top) * index) / 23,
    })),
  size = { width: 340, height: 190 },
  /** With the field for tags open, and those on a second line. */
  grown = { width: 340, height: 390 };
const opened = (ends: readonly [ScreenBox, ScreenBox], taken: ScreenBox, room = view) =>
  boxOf(
    createArrangement()(
      [{ key: 'menu', as: 'menu', of: 'c1', size, ...cabled(taken, ends, between(...ends), room) }],
      room,
    ).get('menu')!,
    grown,
  );

test('the menu of a cable covers neither end of it, nor when it has grown, wherever they are', () => {
  for (const ends of [
    [plug(200, 300), plug(800, 300)],
    [plug(490, 380), plug(530, 420)],
    [plug(30, 30), plug(970, 640)],
    [plug(500, 40), plug(500, 760)],
    [plug(30, 400), plug(60, 700)],
    [plug(960, 90), plug(900, 700)],
  ] as const)
    for (const taken of [ends[0], ends[1], box(490, 390, 510, 410)]) {
      const menu = opened(ends, taken);
      assert.ok(inView(menu), `leaves the picture: ${JSON.stringify(menu)}`);
      for (const end of ends) assert.ok(apart(menu, end), `covers an end: ${JSON.stringify([menu, end])}`);
    }
});

test('it leaves the cable itself free where there is room beside it', () => {
  const ends = [plug(200, 150), plug(800, 150)] as const,
    menu = opened(ends, box(490, 140, 510, 160));
  assert.ok(between(...ends).every(({ left, top }) => apart(menu, box(left, top, left, top))));
});

test('in a picture too small for both ends to stay free, the one the cable was taken near does', () => {
  const small = box(0, 0, 420, 560),
    ends = [plug(210, 60), plug(210, 500)] as const;
  for (const [near, far] of [ends, [ends[1], ends[0]] as const]) {
    const menu = opened(ends, near, small);
    assert.ok(apart(menu, near), 'the near end is covered');
    assert.ok(!apart(menu, far), 'this picture has room for both');
  }
});
