/**
 * Where the modules that lie on the desk are: each on the next free place beside its rack, found as that of a device is.
 * The flat view of the desk and the 3D one ask here and nowhere else.
 */
import { fits, GAP_MM } from './fit.ts';
import { freePlace, type Standing } from './freePlace.ts';
import { cornersOf, outlineAt, rectAround, type Outline, type Rect, type Size } from './outline.ts';

export type Loose = Size & { id: string };
export type Lying = Rect & { id: string };

const sameSize = ({ minX, maxX, minZ, maxZ }: Rect, { width, depth }: Size) =>
  Math.abs(maxX - minX - width) < 1e-6 && Math.abs(maxZ - minZ - depth) < 1e-6;

/**
 * `own` is the case of the rack they lie beside, `others` all else they keep clear of, in the same frame. One that has a
 * place in `before` keeps it while nothing is in the way there.
 */
export function lay(
  own: Outline,
  loose: readonly Loose[],
  others: readonly Outline[],
  before?: ReadonlyMap<string, Rect>,
): Lying[] {
  const taken: Standing[] = [{ outline: own, tall: true }, ...others.map(outline => ({ outline, tall: false }))],
    laid = new Map<string, Lying>();
  const put = (id: string, rect: Rect) => {
    laid.set(id, { id, ...rect });
    taken.push({ outline: cornersOf(rect), tall: false });
  };
  for (const item of loose) {
    const at = before?.get(item.id);
    if (at && sameSize(at, item) && taken.every(other => fits(cornersOf(at), other.outline))) put(item.id, at);
  }
  for (const item of loose) {
    if (laid.has(item.id)) continue;
    // Beyond the largest desk they go on in a row to the right, so that none is lost.
    const place = freePlace(item, false, taken) ?? {
      x: rectAround(taken.flatMap(({ outline }) => outline)).maxX + GAP_MM + item.width / 2,
      z: 0,
    };
    put(item.id, rectAround(outlineAt(item, place)));
  }
  return loose.map(({ id }) => laid.get(id)!);
}
