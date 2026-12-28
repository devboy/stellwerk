// Where everything on the desk stands: what looking at it, switching or coming back may not change.
import { apart, endsAt, type Jack } from '../smoke/hand.ts';
import type { Visitor } from './visitor.ts';

const rounded = (world: readonly number[]) => world.map(Math.round).join(',');

/** Every jack and both ends of every cable, by name. */
export async function standing({ hand }: Visitor) {
  const { lines } = await hand.report();
  return new Map([
    ...(await hand.jacks()).map(({ thing, port, world }) => [`${thing} ${port}`, rounded(world)] as const),
    ...lines.map(({ id, ends }) => [`cable ${id}`, ends.map(rounded).join(' ')] as const),
  ]);
}
export type Standing = Awaited<ReturnType<typeof standing>>;

/** What stands elsewhere, is gone or is new. */
export const changed = (before: Standing, after: Standing) =>
  [...new Set([...before.keys(), ...after.keys()])].filter(name => before.get(name) !== after.get(name));

/** A plug and the room it leaves around a jack. */
const REACH_MM = 45;

/** Cables of which an end is in no jack: they hang in the air. */
export async function looseCables({ hand }: Visitor) {
  const jacks = await hand.jacks(),
    { lines } = await hand.report();
  return lines
    .filter(({ ends }) => ends.some(end => !jacks.some(({ world }) => apart(world, end) < REACH_MM)))
    .map(({ id }) => id);
}

export const cableCount = async ({ hand }: Visitor) => (await hand.report()).lines.filter(({ id }) => id).length;

/** Jacks in clear sight that no cable is in. */
export async function freeJacks({ hand, page }: Visitor, wanted: (jack: Jack) => boolean) {
  const { width, height } = page.viewportSize()!,
    { lines } = await hand.report();
  return (await hand.jacks()).filter(
    (jack): jack is Jack & { at: NonNullable<Jack['at']> } =>
      !!jack.at &&
      wanted(jack) &&
      !lines.some(line => endsAt(line, jack.world)) &&
      jack.at.x > 40 &&
      jack.at.x < width - 40 &&
      jack.at.y > 90 &&
      jack.at.y < height - 70,
  );
}
