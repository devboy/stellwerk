/**
 * What the picture is about as a whole, asked by both views here alone: a rack where one stands, else all that stands on
 * the desk, else the bare table.
 */

/** A desk without a rack is never seen closer than this wide, so that a small device by itself is not blown up. */
export const LEAST_WIDTH_MM = 700;

/** What is looked at on a desk with nothing on it: the space over the middle of the table. */
export const BARE_DESK_MM = { width: 1100, depth: 400, height: 300 };

type Stands = { kind: 'rack' | 'gear' };

/** The rack that stands first, which the cable holder hangs on and the light is made for. */
export const firstRack = <Thing extends Stands>(standing: readonly Thing[]): Thing | undefined =>
  standing.find(({ kind }) => kind === 'rack');

/** A rack that has come to a desk which had none: it is seen with all that was there, not with its neighbour alone. */
export const cameFirst = <Thing extends Stands>(standing: readonly Thing[], thing: Thing): boolean =>
  thing.kind === 'rack' && standing.every(other => other === thing || other.kind !== 'rack');

/** The cable holder hangs on a rack. Without one it is only in the picture where the desk has it on a stand. */
export const holderStands = (standing: readonly Stands[], stand: object | undefined): boolean =>
  !!stand || !!firstRack(standing);

/** A stretch from left to right, opened about its middle to the least width. */
export function leastAcross(min: number, max: number): readonly [number, number] {
  const more = Math.max(0, LEAST_WIDTH_MM - (max - min)) / 2;
  return [min - more, max + more];
}
