import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { focusLayout, type Neighbour } from './focusLayout.ts';
import { PATCHED } from './patchedRack.testdata.ts';
import { carouselLayout } from './carouselLayout.ts';
import { seenHeight, type Arrangement, type Size } from './stage.ts';

const HP = 5.08,
  panel = (hp: number): Size => ({ width: hp * HP, height: 128.5 });
const neighbours = (prefix: string, ...hps: number[]): Neighbour[] =>
  hps.map((hp, index) => ({ id: `${prefix}${index}`, size: panel(hp), at: index }));
type Box = { id: string; left: number; right: number; bottom: number; top: number };
const boxes = ({ standings }: Arrangement, sizes: ReadonlyMap<string, Size>): Box[] =>
  [...standings].map(
    ([
      id,
      {
        position: { x, y },
        scale,
      },
    ]) => {
      const { width, height } = sizes.get(id)!;
      return {
        id,
        left: x - (width * scale) / 2,
        right: x + (width * scale) / 2,
        bottom: y - (height * scale) / 2,
        top: y + (height * scale) / 2,
      };
    },
  );
const overlap = (a: Box, b: Box) =>
  a.left < b.right - 1e-6 && b.left < a.right - 1e-6 && a.bottom < b.top - 1e-6 && b.bottom < a.top - 1e-6;

/** What the camera sees of the panels once everything stands still: their outlines and any point on them, from 0 to 1 across the picture and down. */
function seen({ standings, shot }: Arrangement, sizes: ReadonlyMap<string, Size>, aspect: number) {
  const camera = new THREE.PerspectiveCamera(shot.fov, aspect, 1, 5000);
  camera.position
    .copy(shot.target)
    .add(new THREE.Vector3(0, 0, shot.distance).applyEuler(new THREE.Euler(-shot.pitch, shot.yaw, 0, 'YXZ')));
  camera.lookAt(shot.target);
  camera.updateMatrixWorld(true);
  const point = (id: string, x: number, y: number) => {
    const { position, quaternion, scale } = standings.get(id)!,
      { width, height } = sizes.get(id)!;
    const at = new THREE.Vector3(x - width / 2, height / 2 - y, 0)
      .multiplyScalar(scale)
      .applyQuaternion(quaternion)
      .add(position)
      .project(camera);
    return { x: (at.x + 1) / 2, y: (1 - at.y) / 2 };
  };
  const outline = (id: string): Box => {
    const { width, height } = sizes.get(id)!,
      corners = [point(id, 0, 0), point(id, width, 0), point(id, 0, height), point(id, width, height)];
    return {
      id,
      left: Math.min(...corners.map(({ x }) => x)),
      right: Math.max(...corners.map(({ x }) => x)),
      bottom: Math.min(...corners.map(({ y }) => y)),
      top: Math.max(...corners.map(({ y }) => y)),
    };
  };
  return { point, outlines: [...standings.keys()].map(outline) };
}
const center = new THREE.Vector3(0, 200, 500);
/** A window with the part of its width that the words at the left take there. */
const WINDOWS = [
  { width: 1600, height: 1000, words: 0.22 },
  { width: 3840, height: 2160, words: 0.16 },
  { width: 1100, height: 900, words: 0.24 },
  { width: 2200, height: 1000, words: 0 },
];

function checkFocus(
  size: Size,
  sources: readonly Neighbour[],
  destinations: readonly Neighbour[],
  { width, height, words }: (typeof WINDOWS)[number],
  where: string,
) {
  const aspect = width / height,
    sizes = new Map([
      ['focus', size],
      ...[...sources, ...destinations].map(neighbour => [neighbour.id, neighbour.size] as const),
    ]);
  const picture = seen(focusLayout({ id: 'focus', size, sources, destinations, center, aspect, words }), sizes, aspect),
    all = picture.outlines,
    focus = all.find(({ id }) => id === 'focus')!;
  for (const [index, box] of all.entries()) {
    for (const other of all.slice(index + 1)) assert.ok(!overlap(box, other), `${box.id} covers ${other.id} ${where}`);
    assert.ok(
      box.left >= words && box.right <= 1 && box.bottom >= 0 && box.top <= 1,
      `${box.id} leaves its part of the picture ${where}`,
    );
  }
  for (const { id } of sources)
    assert.ok(all.find(box => box.id === id)!.right < focus.left - 0.02, `${id} is too close ${where}`);
  for (const { id } of destinations)
    if (!sources.some(source => source.id === id))
      assert.ok(all.find(box => box.id === id)!.left > focus.right + 0.02, `${id} is too close ${where}`);
  return {
    ...picture,
    focus,
    across: Math.max(...all.map(({ right }) => right)) - Math.min(...all.map(({ left }) => left)),
  };
}

test('in focus the camera sees every module whole, whatever is patched to it', () => {
  for (const window of WINDOWS)
    for (const hp of [2, 14, 60])
      for (const [ins, outs] of [
        [[32, 16], [10]],
        [
          [4, 4, 4, 4, 4, 60],
          [2, 34],
        ],
        [[], []],
        [[14], [8, 8, 8, 12, 41, 34, 60, 2, 2]],
      ] as const) {
        checkFocus(
          panel(hp),
          neighbours('in', ...ins),
          neighbours('out', ...outs),
          window,
          `at ${window.width} with ${hp} HP and ${ins.length}/${outs.length} neighbours`,
        );
      }
});

test('in focus every cable of the real rack can be seen at both of its jacks', () => {
  const sizeOf = (module: string): Size => ({
    width: PATCHED.modules[module]!.hp * HP,
    height: PATCHED.modules[module]!.height,
  });
  for (const window of WINDOWS)
    for (const module of Object.keys(PATCHED.modules)) {
      const cables = PATCHED.cables.flatMap(({ from, to }) =>
        from.module === to.module
          ? []
          : from.module === module
            ? [{ here: from, there: to, comesIn: false }]
            : to.module === module
              ? [{ here: to, there: from, comesIn: true }]
              : [],
      );
      const gather = (comesIn: boolean): Neighbour[] =>
        [...new Set(cables.filter(cable => cable.comesIn === comesIn).map(({ there }) => there.module))].map(id => ({
          id,
          size: sizeOf(id),
          at: cables.find(cable => cable.there.module === id)!.here.y,
        }));
      const sources = gather(true),
        destinations = gather(false),
        where = `at ${window.width} around ${module}`;
      const { point, outlines, focus, across } = checkFocus(sizeOf(module), sources, destinations, window, where);
      for (const { here, there } of cables)
        for (const [id, { x, y }] of [
          ['focus', here],
          [there.module, there],
        ] as const) {
          const jack = point(id, x, y),
            over = outlines
              .filter(
                ({ left, right, bottom, top }) =>
                  jack.x >= left && jack.x <= right && jack.y >= bottom && jack.y <= top,
              )
              .map(box => box.id);
          assert.deepEqual(over, [id], `a jack of ${id} is covered ${where}`);
        }
      if (window.height >= 1000 && sizeOf(module).width < 125 && window.words)
        assert.ok(
          focus.top - focus.bottom > 0.74,
          `${module} is only ${(focus.top - focus.bottom).toFixed(2)} high ${where}`,
        );
      if (
        sources.length &&
        destinations.some(({ id }) => !sources.some(source => source.id === id)) &&
        window.words &&
        sizeOf(module).width > 45
      )
        assert.ok(across > 0.66, `the group is only ${across.toFixed(2)} wide ${where}`);
    }
});

test('a row of found modules stands beside the list, the chosen one in its middle and in whole', () => {
  for (const aspect of [1.5, 1.8, 2.2])
    for (const hp of [4, 14, 56, 84]) {
      const words = 0.36,
        layout = carouselLayout({ aspect, words, desk: { topY: -52, caseFrontZ: 365, centerX: 0 } }),
        size = panel(hp),
        scale = layout.scaleOf(size);
      const { position, scale: stands } = layout.standing({ at: 0, slots: 0, presence: 1 }, size, scale),
        half = (size.width * stands) / 2;
      const wide = seenHeight(layout.shot.distance) * aspect,
        where = `${hp} HP at ${aspect}`;
      assert.ok(
        position.x - half >= wide * (words - 0.5) && position.x + half <= wide / 2,
        `${where} leaves the picture or covers the list`,
      );
      const beside = layout.standing({ at: 200, slots: 1, presence: 1 }, size, scale);
      assert.ok(beside.position.z < position.z, `${where}: the middle one isn't in front`);
    }
});
