/** Where the things of a desk are, in millimetres, and whether one fits where it is wanted. */
import { DESK_GRID, type Gear, type Place, type Project, type Thing } from '../generated/contracts.ts';
import type { DeskParts } from '../model/desk/cables.ts';
import { fitsDesk } from '../model/desk/deskSize.ts';
import { fits } from '../model/desk/fit.ts';
import {
  cornersOf,
  outlineAt,
  rectAround,
  turnedPoint,
  type Outline,
  type Point,
  type Rect,
  type Size,
} from '../model/desk/outline.ts';
import { snapped, yawOf } from '../model/desk/place.ts';

const STEP = DESK_GRID.stepMm;

/** A kept place counts in steps of the grid; everything that draws or measures counts in millimetres. */
export const inMillimetres = (place: Place): Place => ({ ...place, x: place.x * STEP, z: place.z * STEP });
export const inSteps = (place: Place): Place => ({ ...place, x: place.x / STEP, z: place.z / STEP });

export const placeAt = (place: Place, { x, z }: Point): Place => ({ ...place, x: snapped(x), z: snapped(z) });

/** What a thing takes: itself about its middle, and for a rack the strip beside it, counted from that middle. */
export type Footprint = { size: Size; beside: Rect | null };

export type Standing = { thing: Thing; name: string; place: Place } & Footprint;

/** The things that are there to see: a deleted rack keeps its place on the desk, unseen, unless it is at hand. */
export const present = (things: readonly Thing[], atHand: string, deleted: ReadonlySet<string>): readonly Thing[] =>
  things.filter(({ rack }) => !rack || rack === atHand || !deleted.has(rack));

/** The things with what it takes to draw and measure them; one whose rack or gear is not there is left out. */
export const standingOf = (
  things: readonly Thing[],
  gear: ReadonlyMap<string, Gear>,
  footprints: ReadonlyMap<string, Footprint>,
  rackName: (rack: string) => string,
): Standing[] =>
  things.flatMap(thing => {
    const device = thing.gear ? gear.get(thing.gear) : undefined,
      taken = device
        ? { size: { width: device.size.widthMm, depth: device.size.depthMm }, beside: null }
        : footprints.get(thing.rack ?? '');
    if (!taken) return [];
    return [{ thing, name: device?.model ?? rackName(thing.rack!), ...taken, place: inMillimetres(thing.place) }];
  });

export const partsOf = (
  things: readonly Thing[],
  racks: ReadonlyMap<string, Project>,
  gear: ReadonlyMap<string, Gear>,
): DeskParts => ({ things, project: id => racks.get(id), gear: id => gear.get(id) });

/** The thing itself first, then what lies beside it; both turn with it. */
export function outlinesOf({ size, beside, place }: Pick<Standing, 'size' | 'beside' | 'place'>): Outline[] {
  const own = outlineAt(size, place);
  if (!beside) return [own];
  const yaw = yawOf(place.turn);
  const strip = cornersOf(beside).map(corner => {
    const { x, z } = turnedPoint(corner, yaw);
    return { x: x + place.x, z: z + place.z };
  });
  return [own, strip];
}

/** What a new thing has to keep clear of: all of it, of which only a case hides what is behind. */
export const obstaclesOf = (standing: readonly Standing[]) =>
  standing.flatMap(item =>
    outlinesOf(item).map((outline, part) => ({ outline, tall: !part && item.thing.rack !== undefined })),
  );

/** Why a thing does not fit where it is, or null. The first thing on the desk comes first. */
export function whyNot(wanted: Standing, standing: readonly Standing[]): string | null {
  const own = outlinesOf(wanted),
    others = standing.filter(({ thing }) => thing.id !== wanted.thing.id),
    hit = others.find(other => outlinesOf(other).some(taken => own.some(part => !fits(part, taken))));
  if (hit) return `Too close to the ${hit.name}`;
  if (!others.length) return null;
  const [first, ...rest] = [...others.flatMap(outlinesOf), ...own].map(rectAround);
  return fitsDesk(first!, rest, (first!.minX + first!.maxX) / 2) ? null : 'The desk does not reach that far';
}
