// What a hand does in 3D, where the page is one picture: it finds what is in it, waits until that holds still, points at
// it and clicks. It needs a build that answers tests: `make build VITE_TEST_HOOKS=1`.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

/** A cable leaves its jack through a plug, so its line starts this close to it at most. */
export const PLUG_MM = 40;
/**
 * A runner draws 3D in software, at a frame or so a second, and a back or a cable takes many frames to come to rest: this
 * much for one of those to happen, far more than it needs, so that only something that never happens fails.
 */
const HAPPENS_MS = 240_000;

/** The pointer goes to a place in so many moves. Each waits for a frame, and in software one with a cable in hand takes seconds. */
export const STEPS = 3;

/** A place in the scene, in millimetres. */
export type World = readonly number[];
export type Seen = { x: number; y: number };
export type Jack = { thing: string; port: string; at: Seen | null; world: World };
export type SeenJack = Jack & { at: Seen };
type Line = { id: string | null; ends: [World, World]; middle: World };
/** What the test build of the app answers, as far as the checks ask. */
type Answers = {
  /** Nothing is being saved and nothing in the picture is still moving. */
  atRest: boolean;
  /** No back of a device is coming up or going down. */
  backsStill: boolean;
  hand: { kind: string };
  jacks(): { key: string; at: Seen | null; world: World }[];
  lines(): Line[];
  /** How many times a cable has been worked out so far. */
  hung(): number;
  /** Where on the page the thing is seen, or null. */
  place(kind: Placed, id: string, part?: string): Seen | null;
};
export type Placed = 'jack' | 'control' | 'plug' | 'module' | 'cable' | 'holder' | 'steel' | 'grip';

export const apart = (a: World, b: World) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** Whether one end of the cable is in the jack that stands there. */
export const endsAt = (line: Line, jack: World) => line.ends.some(end => apart(end, jack) < PLUG_MM);

export function handIn3D(page: Page) {
  const report = () =>
    page.evaluate(() => {
      const { jacks, lines, hand, atRest, backsStill, hung } = (
        window as unknown as { __stellwerkTest: { studio(): Answers } }
      ).__stellwerkTest.studio();
      return { jacks: jacks(), lines: lines(), holding: hand.kind === 'cable', atRest, backsStill, hung: hung() };
    });

  /** Waits for it, and says what did not happen otherwise. */
  async function until<Result>(
    read: () => Promise<Result | null | undefined | false>,
    what: string | (() => string),
  ): Promise<Result> {
    const end = Date.now() + HAPPENS_MS;
    for (;;) {
      const found = await read();
      if (found) return found;
      if (Date.now() >= end) assert.fail(typeof what === 'string' ? what : what());
      await page.waitForTimeout(200);
    }
  }

  const jacks = async (): Promise<Jack[]> =>
    (await report()).jacks.map(({ key, at, world }) => {
      const [thing, port] = key.split('\u0000') as [string, string];
      return { thing, port, at, world };
    });
  const jack = async (thing: string, port: string) =>
    (await jacks()).find(other => other.thing === thing && other.port === port);

  /**
   * A jack in sight once the backs are still, as far as `is` says it has got: where it is seen and where it stands are
   * only worth clicking and comparing then.
   */
  const settled = (
    thing: string,
    port: string,
    what: string | (() => string) = `${thing} ${port} is not in sight`,
    is: (world: World) => boolean = () => true,
  ) =>
    until(async () => {
      const found = (await report()).backsStill && (await jack(thing, port));
      return found && found.at && is(found.world) ? (found as SeenJack) : null;
    }, what);

  /** Nothing at all moves. Only for an empty hand: a cable in it swings for minutes where 3D is drawn slowly. */
  const atRest = () => until(async () => (await report()).atRest, 'the desk does not come to rest');

  const place = (kind: Placed, id: string, part?: string) =>
    page.evaluate(
      asked =>
        (window as unknown as { __stellwerkTest: { studio(): Answers } }).__stellwerkTest
          .studio()
          .place(asked.kind, asked.id, asked.part),
      { kind, id, part },
    );

  const pointAt = ({ x, y }: Seen) => page.mouse.move(x, y, { steps: STEPS });
  async function click(at: Seen) {
    await pointAt(at);
    await page.mouse.click(at.x, at.y);
  }

  const holding = async () => (await report()).holding;
  /** The picture learns of the cable a moment after the key: only then does a click or the pointer mean it. */
  async function takeCable() {
    await page.keyboard.press('c');
    await until(holding, 'no cable in the hand');
  }
  const emptied = () => until(async () => !(await holding()), 'still in the hand');
  const cableInHand = async () => (await report()).lines.find(({ id }) => id === null);
  const cableAt = async (world: World) => (await report()).lines.find(line => line.id !== null && endsAt(line, world));

  return {
    report,
    until,
    jacks,
    jack,
    settled,
    atRest,
    place,
    pointAt,
    click,
    takeCable,
    holding,
    emptied,
    cableInHand,
    cableAt,
  };
}
