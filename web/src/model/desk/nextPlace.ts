/**
 * Where what arrives on a desk lands: beside all that stands there, to the right, else to the left, in front or behind.
 * The + on the desk marks this same side; the desk fits itself to what has landed.
 */
import type { Place } from '../../generated/contracts.ts';
import { deskHolds } from './deskSize.ts';
import { fits } from './fit.ts';
import { freePlace, type Standing } from './freePlace.ts';
import { cornersOf, outlineAt, rectAround, type Outline, type Size } from './outline.ts';
import { snapped } from './place.ts';

/** What stays between a newcomer and what was there. */
export const AWAY_MM = 40;

/** `level` is where the middle of one beside the others is, front to back; `standing` has the first thing first. */
export function beside(size: Size, level: number, standing: readonly Outline[]): Place[] {
  const all = rectAround(standing.flat()),
    own = rectAround(standing[0]!),
    z = snapped(level),
    x = snapped((own.minX + own.maxX) / 2);
  return [
    { x: snapped(all.maxX + AWAY_MM + size.width / 2, Math.ceil), z },
    { x: snapped(all.minX - AWAY_MM - size.width / 2, Math.floor), z },
    { x, z: snapped(all.maxZ + AWAY_MM + size.depth / 2, Math.ceil) },
    { x, z: snapped(all.minZ - AWAY_MM - size.depth / 2, Math.floor) },
  ];
}

/** Null when the largest desk has no room left. */
export function nextPlace(size: Size, tall: boolean, standing: readonly Standing[]): Place | null {
  const outlines = standing.map(({ outline }) => outline),
    [first] = outlines;
  if (!first) return { x: 0, z: 0 };
  const free = (place: Place) => {
    const own = outlineAt(size, place);
    return outlines.every(other => fits(own, other)) && deskHolds([...outlines, own]);
  };
  return beside(size, rectAround(first).maxZ - size.depth / 2, outlines).find(free) ?? freePlace(size, tall, standing);
}
