import * as THREE from 'three';
import { FOV, seenHeight, stand, type Arrangement, type Size, type Standing } from './stage.ts';

/** A module that is patched to the one in focus. `at` is how far down the panel its cable goes in, for cables that don't cross. */
export type Neighbour = { id: string; size: Size; at: number };
export type FocusScene = {
  id: string;
  size: Size;
  sources: readonly Neighbour[];
  destinations: readonly Neighbour[];
  /** The place right in front of the rack where all of it stands. */
  center: THREE.Vector3;
  aspect: number;
  /** The part of the picture at its left edge that belongs to words. */
  words?: number;
};

/**
 * How much of the picture's height, and of its part beside the words, the module in focus takes at most: nearly all of it
 * by itself, less with modules beside it. And how much is kept free around everything.
 */
const FILLS = { height: 0.75, width: { alone: 0.9, among: 0.64 } },
  FREE = { side: 0.04, top: 0.1, bottom: 0.15 };
/** Neighbours are clearly smaller than the module in focus, but no smaller than they have to be beside a very wide one. */
const LARGEST = { scale: 0.66, height: 0.46 };
/** Between a module and its neighbours: at least so much of the picture's width, and more where there is room. `name` is for the words above a panel. */
const GAP = { least: 0.035, most: 0.1, name: 30 };
/** Neighbours stand a little behind and turn towards the module in focus. */
const BEHIND_MM = 34,
  TURN = 0.24;
/** A wide panel turns less, or its outer edge would come too near. */
const OUTER_EDGE_MM = 13;
/** Neither side takes more than the rest of the room from the other. */
const LEAST_SHARE = 0.3;

type Side = { places: ReadonlyMap<string, Place>; width: number };
type Place = { x: number; y: number; scale: number; halfWidth: number };

/** The module in the middle, what feeds it on its left and what it feeds on its right, so that signals run as they are read. */
export function focusLayout({ id, size, sources, destinations, center, aspect, words = 0 }: FocusScene): Arrangement {
  const left = [...sources],
    right = destinations.filter(({ id: other }) => !sources.some(source => source.id === other));
  const sides = Number(left.length > 0) + Number(right.length > 0),
    fills = sides ? FILLS.width.among : FILLS.width.alone;
  const visible = Math.max(size.height / FILLS.height, size.width / (fills * (1 - words) * aspect)),
    seenWidth = visible * aspect;
  const distance = (100 * visible) / seenHeight(100),
    height = visible * (1 - FREE.top - FREE.bottom),
    middle = center.y + (visible * (FREE.bottom - FREE.top)) / 2;
  const room = seenWidth * (1 - words - 2 * FREE.side),
    least = seenWidth * GAP.least;
  const beside = room - size.width - sides * least,
    share = shareOfLeft(left, right),
    largest = Math.max(LARGEST.scale, Math.min(1, (LARGEST.height * visible) / size.height));
  const onLeft = fill(left, beside * share, height, largest),
    onRight = fill(right, beside * (1 - share), height, largest);

  // What is left over widens the gaps first; the whole group stands in the middle of its part of the picture.
  const spare = beside - onLeft.width - onRight.width,
    gap = sides ? least + Math.min(spare / sides, seenWidth * (GAP.most - GAP.least)) : 0;
  const group = onLeft.width + onRight.width + size.width + sides * gap,
    start = center.x - group / 2;
  const x = start + (left.length ? onLeft.width + gap : 0) + size.width / 2;
  const standings = new Map<string, Standing>([[id, stand(x, middle, center.z)]]),
    target = new THREE.Vector3(center.x - (seenWidth * words) / 2, center.y, center.z);
  /** Farther away everything seems smaller and nearer to the middle, so it is as much larger and farther out. */
  const further = (distance + BEHIND_MM) / distance;
  for (const [side, { places }] of [
    [-1, onLeft],
    [1, onRight],
  ] as const)
    for (const [other, place] of places) {
      const seenX = x + side * (size.width / 2 + gap + place.x),
        seenY = middle + place.y;
      standings.set(
        other,
        stand(
          target.x + (seenX - target.x) * further,
          target.y + (seenY - target.y) * further,
          center.z - BEHIND_MM,
          -side * Math.min(TURN, OUTER_EDGE_MM / place.halfWidth),
          0,
          place.scale * further,
        ),
      );
    }
  return { standings, shot: { target, yaw: 0, pitch: 0, distance, fov: FOV } };
}

/** How much of the room beside the module its left side gets: as much as its panels need, compared with the right. */
function shareOfLeft(left: readonly Neighbour[], right: readonly Neighbour[]): number {
  if (!left.length || !right.length) return left.length ? 1 : 0;
  const need = (neighbours: readonly Neighbour[]) =>
    Math.max(
      ...neighbours.map(({ size }) => size.width),
      Math.sqrt(neighbours.reduce((sum, { size }) => sum + size.width * size.height, 0)),
    );
  return Math.max(LEAST_SHARE, Math.min(1 - LEAST_SHARE, need(left) / (need(left) + need(right))));
}

/** Puts panels into columns, as few and as large as they fit. X runs away from the middle, Y up from its height. */
function fill(neighbours: readonly Neighbour[], width: number, height: number, largest: number): Side {
  if (!neighbours.length) return { places: new Map(), width: 0 };
  const items = [...neighbours].sort((a, b) => a.at - b.at),
    best = { scale: 0, columns: 1 };
  for (let columns = 1; columns <= items.length; columns += 1) {
    const scale = Math.min(largest, scaleFor(split(items, columns), width, height));
    if (scale > best.scale * 1.06) Object.assign(best, { scale, columns });
  }
  const scale = best.scale,
    places = new Map<string, Place>();
  let x = 0;
  for (const column of split(items, best.columns)) {
    const wide = Math.max(...column.map(({ size }) => size.width)) * scale,
      tall = column.reduce((sum, { size }) => sum + (size.height + GAP.name) * scale, 0);
    let y = tall / 2 - GAP.name * scale;
    for (const { id, size } of column) {
      // Panels keep to the inner edge, where their cables leave.
      places.set(id, {
        x: x + (size.width * scale) / 2,
        y: y - (size.height * scale) / 2,
        scale,
        halfWidth: (size.width * scale) / 2,
      });
      y -= (size.height + GAP.name) * scale;
    }
    x += wide + GAP.name * scale;
  }
  return { places, width: x - GAP.name * scale };
}

function split<Item>(items: readonly Item[], columns: number): Item[][] {
  const each = Math.ceil(items.length / columns);
  return Array.from({ length: columns }, (_, index) => items.slice(index * each, (index + 1) * each)).filter(
    ({ length }) => length > 0,
  );
}

function scaleFor(columns: readonly (readonly Neighbour[])[], width: number, height: number): number {
  const wide = columns.reduce(
    (sum, column) => sum + Math.max(...column.map(({ size }) => size.width)) + GAP.name,
    -GAP.name,
  );
  const tall = Math.max(...columns.map(column => column.reduce((sum, { size }) => sum + size.height + GAP.name, 0)));
  return Math.min(width / wide, height / tall);
}
