/** What of the studio stands on a desk, as things that can be taken in hand beside racks and gear. */
import type { StudioThing } from '../generated/contracts.ts';
import { lampAndPlant, smallThings, STUDIO_SIZE, type StudioDecor, type StudioSet } from '../model/desk/decor.ts';
import { deskUnder } from '../model/desk/deskSize.ts';
import { cornersOf, rectAround } from '../model/desk/outline.ts';
import { studioId } from '../views/desk.ts';
import { inMillimetres, outlinesOf, type Standing } from './layout.ts';

export const STUDIO_NAMES: Readonly<Record<StudioDecor, string>> = {
  plant: 'Plant',
  lamp: 'Lamp',
  cactus: 'Cactus',
  headphones: 'Headphones',
};
export const STUDIO_KINDS = Object.keys(STUDIO_NAMES) as StudioDecor[];

export type StudioStanding = Standing & {
  studio: StudioDecor;
  /** The user put it there, so it takes its place; otherwise it steps aside for whatever comes. */
  placed: boolean;
};

/** Every one that is on the desk, where it was put or where it has stepped aside to. */
export function studioStanding(standing: readonly Standing[], kept: readonly StudioThing[]): StudioStanding[] {
  if (!standing.length) return [];
  const outlines = standing.flatMap(outlinesOf),
    desk = deskUnder(outlines),
    rects = outlines.map(rectAround),
    first = rectAround(outlinesOf(standing[0]!)[0]!),
    centre = (first.minX + first.maxX) / 2;
  const set: StudioSet = {};
  for (const { kind, place, off } of kept) {
    if (!(kind in STUDIO_NAMES)) continue;
    if (off) set[kind as StudioDecor] = 'off';
    else if (place) set[kind as StudioDecor] = inMillimetres(place);
  }
  const corners = lampAndPlant(desk, rects, set),
    where = { ...corners, ...smallThings(desk, rects, corners, centre, set) };
  return STUDIO_KINDS.flatMap(kind => {
    const at = where[kind],
      mine = kept.find(item => item.kind === kind);
    // One that found no room on the desk stands on the floor, and is not on the desk to be taken.
    if (!at?.onDesk) return [];
    const { width, depth } = STUDIO_SIZE[kind],
      place = { x: at.x, z: at.z, turn: mine?.place?.turn };
    return [
      {
        thing: { id: studioId(kind), place: mine?.place ?? { x: 0, z: 0 } },
        name: STUDIO_NAMES[kind],
        size: { width, depth },
        beside: null,
        place,
        studio: kind,
        placed: !!mine?.place,
      },
    ];
  });
}

/** What takes room on the desk for a newcomer: racks, gear, and of the studio what the user put somewhere. */
export const inTheWay = (standing: readonly Standing[], studio: readonly StudioStanding[]): Standing[] => [
  ...standing,
  ...studio.filter(item => item.placed),
];
