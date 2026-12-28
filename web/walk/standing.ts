// Where everything on the desk stands: what looking at it, switching or coming back may not change.
import { apart, endsAt, type Jack } from '../smoke/hand.ts';
import type { Visitor } from './visitor.ts';

/** Less than this is no move: a cable ends a hair elsewhere when its plug is turned anew. */
const HAIR_MM = 2;

/** Every jack and both ends of every cable, by name. */
export async function standing({ hand }: Visitor): Promise<ReadonlyMap<string, readonly number[]>> {
  const { lines } = await hand.report();
  return new Map([
    ...(await hand.jacks()).map(({ thing, port, world }) => [`${thing} ${port}`, world] as const),
    ...lines.map(({ id, ends }) => [`cable ${id}`, ends.flat()] as const),
  ]);
}
export type Standing = Awaited<ReturnType<typeof standing>>;

/** What stands elsewhere, is gone or is new, and by how much at most along one axis. */
export const changed = (before: Standing, after: Standing) =>
  [...new Set([...before.keys(), ...after.keys()])].flatMap((name): { name: string; mm: number | string }[] => {
    const from = before.get(name),
      to = after.get(name);
    if (!from || !to) return [{ name, mm: from ? 'gone' : 'new' }];
    const mm = Math.max(...from.map((value, axis) => Math.abs(value - to[axis]!)));
    return mm > HAIR_MM ? [{ name, mm: Math.round(mm) }] : [];
  });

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
