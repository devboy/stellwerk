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
      beside: 'cable',
      box: box(515, 325, 535, 345),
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
  beside: 'cable',
  box: at,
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
    grown = top(460);
  assert.ok(grown < opened);
  assert.equal(top(190), grown);
});

test('a menu whose cable is out of sight waits to open', () => {
  const arrange = createArrangement();
  assert.equal(arrange([menu('c1', null)], view).get('menu'), null);
  assert.ok(arrange([menu('c1', box(500, 300, 520, 320))], view).get('menu'));
});
