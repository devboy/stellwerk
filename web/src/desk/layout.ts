/** Where the things of a desk are, in millimetres, and whether one fits where it is wanted. */
import {
  DESK_GRID,
  type Gear,
  type Place,
  type Project,
  type StudioThing,
  type Thing,
} from '../generated/contracts.ts';
import type { DeskParts } from '../model/desk/cables.ts';
import { deskHolds } from '../model/desk/deskSize.ts';
import { fits } from '../model/desk/fit.ts';
import { lampAndPlant, smallThings, STUDIO_SIZE, type StudioDecor, type StudioSet } from '../model/desk/decor.ts';
import {
  cornersOf,
  outlinesAt,
  rectAround,
  type Footprint,
  type Outline,
  type Point,
  type Rect,
} from '../model/desk/outline.ts';
import { snapped } from '../model/desk/place.ts';

const STEP = DESK_GRID.stepMm;

/** A kept place counts in steps of the grid; everything that draws or measures counts in millimetres. */
export const inMillimetres = (place: Place): Place => ({ ...place, x: place.x * STEP, z: place.z * STEP });
export const inSteps = (place: Place): Place => ({ ...place, x: place.x / STEP, z: place.z / STEP });

export const placeAt = (place: Place, { x, z }: Point): Place => ({ ...place, x: snapped(x), z: snapped(z) });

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

export const outlinesOf = ({ size, beside, place }: Standing) => outlinesAt({ size, beside }, place);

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
  // The desk is measured from the first thing, also while that is the one being moved.
  const known = standing.some(({ thing }) => thing.id === wanted.thing.id),
    all = known ? standing.map(item => (item.thing.id === wanted.thing.id ? wanted : item)) : [...standing, wanted],
    outlines = all.flatMap(outlinesOf);
  return deskHolds(outlines) ? null : 'The desk does not reach that far';
}

/** What of the studio lies on the desk, from the middle of the first thing. */
export function studioOutlines(desk: Rect, outlines: readonly Outline[], studio: readonly StudioThing[]): Outline[] {
  const standing = outlines.map(rectAround),
    set: StudioSet = Object.fromEntries(
      studio.flatMap(({ kind, place, off }) =>
        kind in STUDIO_SIZE && (off || place) ? [[kind, off ? 'off' : { x: place!.x * STEP, z: place!.z * STEP }]] : [],
      ),
    ),
    decor = lampAndPlant(desk, standing, set),
    places = { ...decor, ...smallThings(desk, standing, decor, 0, set) };
  return (Object.keys(places) as StudioDecor[]).flatMap(kind => {
    const at = places[kind];
    if (!at?.onDesk) return [];
    const { width, depth } = STUDIO_SIZE[kind];
    return [
      cornersOf({ minX: at.x - width / 2, maxX: at.x + width / 2, minZ: at.z - depth / 2, maxZ: at.z + depth / 2 }),
    ];
  });
}
