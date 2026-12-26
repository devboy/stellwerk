/**
 * What stands out on a side wall, by distance from the back wall: the brick piers, by their middles, and between them a
 * fabric panel each, from pier to pier, so that what hangs there has no edge near but a pier.
 */
const PIERS = [650, 3470, 5530],
  PIER = 520;

export const SIDE_WALL = {
  piers: PIERS,
  pier: PIER,
  panels: PIERS.slice(1).map((next, index) => ({ from: PIERS[index]! + PIER / 2, to: next - PIER / 2 })),
};
