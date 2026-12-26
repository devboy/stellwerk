/** Where the things of a desk are, in millimetres, and whether one fits where it is wanted. */
import { DESK_GRID, type Gear, type Place, type Project, type Thing } from '../generated/contracts.ts';
import type { DeskParts } from '../model/desk/cables.ts';
import { fitsDesk } from '../model/desk/deskSize.ts';
import { fits } from '../model/desk/fit.ts';
import { outlineAt, rectAround, type Outline, type Point, type Size } from '../model/desk/outline.ts';
import { snapped } from '../model/desk/place.ts';

const STEP = DESK_GRID.stepMm;

/** A kept place counts in steps of the grid; everything that draws or measures counts in millimetres. */
export const inMillimetres = (place: Place): Place => ({ ...place, x: place.x * STEP, z: place.z * STEP });
export const inSteps = (place: Place): Place => ({ ...place, x: place.x / STEP, z: place.z / STEP });

export const placeAt = (place: Place, { x, z }: Point): Place => ({ ...place, x: snapped(x), z: snapped(z) });

export type Standing = { thing: Thing; name: string; size: Size; place: Place };

/** The things with what it takes to draw and measure them; one whose rack or gear is not there is left out. */
export const standingOf = (
  things: readonly Thing[],
  gear: ReadonlyMap<string, Gear>,
  footprints: ReadonlyMap<string, Size>,
  rackName: (rack: string) => string,
): Standing[] =>
  things.flatMap(thing => {
    const device = thing.gear ? gear.get(thing.gear) : undefined,
      size = device ? { width: device.size.widthMm, depth: device.size.depthMm } : footprints.get(thing.rack ?? '');
    if (!size) return [];
    return [{ thing, name: device?.model ?? rackName(thing.rack!), size, place: inMillimetres(thing.place) }];
  });

export const partsOf = (
  things: readonly Thing[],
  racks: ReadonlyMap<string, Project>,
  gear: ReadonlyMap<string, Gear>,
): DeskParts => ({ things, project: id => racks.get(id), gear: id => gear.get(id) });

export const outlineOf = ({ size, place }: Pick<Standing, 'size' | 'place'>): Outline => outlineAt(size, place);

/** Why a thing does not fit where it is, or null. The first thing on the desk comes first. */
export function whyNot(wanted: Standing, standing: readonly Standing[]): string | null {
  const own = outlineOf(wanted),
    others = standing.filter(({ thing }) => thing.id !== wanted.thing.id),
    hit = others.find(other => !fits(own, outlineOf(other)));
  if (hit) return `Too close to the ${hit.name}`;
  const [first, ...rest] = others;
  if (!first) return null;
  const firstRect = rectAround(outlineOf(first)),
    rects = [...rest.map(other => rectAround(outlineOf(other))), rectAround(own)];
  return fitsDesk(firstRect, rects, (firstRect.minX + firstRect.maxX) / 2) ? null : 'The desk does not reach that far';
}
