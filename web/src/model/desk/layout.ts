/** Where the things of a desk are, in millimetres, and whether one fits where it is wanted. */
import { lay, type Loose } from './lying.ts';
import { turnedPoint } from './outline.ts';
import { yawOf } from './place.ts';
import {
  DESK_GRID,
  type Gear,
  type Place,
  type Project,
  type StudioThing,
  type Thing,
} from '../../generated/contracts.ts';
import type { DeskParts } from './cables.ts';
import { deskHolds } from './deskSize.ts';
import { fits } from './fit.ts';
import { cornersOf, outlinesAt, rectAround, type Footprint, type Outline, type Point, type Rect } from './outline.ts';
import { snapped } from './place.ts';

const STEP = DESK_GRID.stepMm;

/** A kept place counts in steps of the grid; everything that draws or measures counts in millimetres. */
export const inMillimetres = (place: Place): Place => ({ ...place, x: place.x * STEP, z: place.z * STEP });
export const inSteps = (place: Place): Place => ({ ...place, x: place.x / STEP, z: place.z / STEP });

export const placeAt = (place: Place, { x, z }: Point): Place => ({ ...place, x: snapped(x), z: snapped(z) });

/** `loose` are the modules of a rack that are not in its case; `hangs` says its sides can take the cable holder. */
export type Standing = {
  thing: Thing;
  name: string;
  place: Place;
  loose?: readonly Loose[];
  hangs?: boolean;
  /** It is deleted: nothing of it is seen, and its place is kept for when it is brought back. */
  deleted?: boolean;
} & Footprint;
export type Measured = Pick<Standing, 'size' | 'beside' | 'loose' | 'hangs'>;

/** The things that are there to see: a deleted rack keeps its place on the desk, unseen, unless it is at hand. */
export const present = (
  things: readonly Thing[],
  atHand: string | null,
  deleted: ReadonlySet<string>,
): readonly Thing[] => things.filter(({ rack }) => !rack || rack === atHand || !deleted.has(rack));

/** The ones `present` leaves out. */
export const absent = (
  things: readonly Thing[],
  atHand: string | null,
  deleted: ReadonlySet<string>,
): readonly Thing[] => things.filter(({ rack }) => rack && rack !== atHand && deleted.has(rack));

/** The things with what it takes to draw and measure them; one whose rack or gear is not there is left out. */
export const standingOf = (
  things: readonly Thing[],
  gear: ReadonlyMap<string, Gear>,
  footprints: ReadonlyMap<string, Measured>,
  rackName: (rack: string) => string,
): Standing[] =>
  things.flatMap(thing => {
    const device = thing.gear ? gear.get(thing.gear) : undefined,
      taken = device
        ? { size: { width: device.size.widthMm, depth: device.size.depthMm }, beside: [] }
        : footprints.get(thing.rack ?? '');
    if (!taken) return [];
    return [{ thing, name: device?.model ?? rackName(thing.rack!), ...taken, place: inMillimetres(thing.place) }];
  });

/**
 * The places that deleted racks keep. Whatever looks for a free place is told of them along with what stands there, and
 * nothing that draws or counts is.
 */
export const keptPlaces = (
  away: readonly Thing[],
  footprints: ReadonlyMap<string, Measured>,
  rackName: (rack: string) => string,
): Standing[] => standingOf(away, new Map(), footprints, rackName).map(item => ({ ...item, deleted: true }));

export const partsOf = (
  things: readonly Thing[],
  racks: ReadonlyMap<string, Project>,
  gear: ReadonlyMap<string, Gear>,
): DeskParts => ({ things, project: id => racks.get(id), gear: id => gear.get(id) });

export const outlinesOf = ({ size, beside, place }: Standing) => outlinesAt({ size, beside }, place);

/** Lays the loose modules of each rack beside it, clear of all that stands there, one rack after the other. */
export function lieLoose(standing: readonly Standing[]): Standing[] {
  const done = [...standing];
  for (const [index, item] of standing.entries()) {
    if (!item.loose?.length) continue;
    const yaw = yawOf(item.place.turn),
      { width, depth } = item.size;
    const around = done
      .flatMap((other, at) => (at === index ? [] : outlinesOf(other)))
      .map(outline => outline.map(({ x, z }) => turnedPoint({ x: x - item.place.x, z: z - item.place.z }, -yaw)));
    const own = cornersOf({ minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 });
    done[index] = { ...item, around, beside: lay(own, item.loose, around) };
  }
  return done;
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
  if (hit)
    return hit.deleted
      ? `That place is kept for ${hit.name}, which is deleted and can be brought back`
      : `Too close to the ${hit.name}`;
  if (!others.length) return null;
  // The desk is measured from the first thing, also while that is the one being moved.
  const known = standing.some(({ thing }) => thing.id === wanted.thing.id),
    all = known ? standing.map(item => (item.thing.id === wanted.thing.id ? wanted : item)) : [...standing, wanted],
    outlines = all.flatMap(outlinesOf);
  return deskHolds(outlines) ? null : 'The desk does not reach that far';
}
