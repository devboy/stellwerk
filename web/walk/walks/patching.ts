import { apart, type SeenJack } from '../../smoke/hand.ts';
import { cableCount, freeJacks, looseCables } from '../standing.ts';
import type { Visitor } from '../visitor.ts';
import type { Walk, Walker } from '../walk.ts';

const inHand = async ({ state }: Visitor) => (await state()).hand.cable?.from;

/** Clicks a jack with a loose cable in hand, and says whether that jack took it. */
async function takes(visitor: Visitor, thing: string, port: string) {
  const { hand, page } = visitor,
    { at } = await hand.settled(thing, port);
  // With the pointer on a jack, a cable would start there.
  await page.mouse.move(2, 500);
  await hand.takeCable();
  await hand.click(at);
  const taken = await hand
    .until(async () => (await inHand(visitor)) ?? !(await hand.report()).holding, 'the click is not answered')
    .catch(() => null);
  await page.keyboard.press('Escape');
  await hand.emptied();
  return typeof taken === 'object' && taken?.instanceId === thing && taken.portId === port;
}

/** The back of a device comes up for a cable alone, and the cable is let go over it. */
async function overTheDevice({ check }: Walker, visitor: Visitor) {
  const { hand, page } = visitor,
    cables = await cableCount(visitor),
    back = (await hand.jacks()).find(({ thing, port }) => thing === 'tr-1000' && /trig|clock/i.test(port))!,
    { at, world } = await hand.settled(back.thing, back.port),
    risen = async () => apart((await hand.jack(back.thing, back.port))!.world, world);
  await hand.pointAt({ x: at.x, y: at.y + 60 });
  await page.waitForTimeout(1500);
  check((await risen()) < 2, 'the back of a device stays down for an empty hand');

  await hand.takeCable();
  const [output] = await freeJacks(visitor, ({ thing, port }) => !/tr-1000|speakers/.test(thing) && /out/i.test(port));
  await hand.click(output!.at);
  await hand.pointAt({ x: at.x, y: at.y + 24 });
  await hand.until(async () => (await risen()) > 10, 'the back of a device comes up for a cable');
  await visitor.keep('back-up');
  await page.keyboard.press('Escape');
  await hand.emptied();
  await page.mouse.move(2, 500);
  await hand.atRest();
  check((await risen()) < 2, 'the back of a device goes down once the cable is let go');
  check((await cableCount(visitor)) === cables, 'a cable let go is gone');
  check(!(await looseCables(visitor)).length, 'no cable hangs in the air after one is let go');
}

/** A rack is carried by its handle with its cables, and set back by Undo. */
async function carryTheRack({ check }: Walker, visitor: Visitor) {
  const { hand, page, app, stepBack } = visitor,
    cables = await cableCount(visitor),
    module = async () => (await hand.jack('maths', 'out3'))!.world,
    from = await module(),
    seen = (await hand.jacks()).filter((jack): jack is SeenJack => !!jack.at && !/tr-1000|speakers/.test(jack.thing)),
    middle = (Math.min(...seen.map(({ at }) => at.x)) + Math.max(...seen.map(({ at }) => at.x))) / 2,
    foot = Math.max(...seen.map(({ at }) => at.y));
  const grip = page.locator('.grip button').first();
  for (const below of [40, 60, 80, 25]) {
    await hand.click({ x: middle, y: foot + below });
    if (
      await grip.waitFor({ timeout: 3000 }).then(
        () => true,
        () => false,
      )
    )
      break;
  }
  check(await grip.count(), 'a click on the case shows its handle');
  if (!(await grip.count())) return;
  const handle = (await grip.boundingBox())!,
    x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2;
  await page.mouse.move(x, y, { steps: 5 });
  await page.mouse.down();
  // At the pace of a hand: some browsers tell the page only of the last of many quick moves.
  for (let step = 1; step <= 12; step++) {
    await page.mouse.move(x - (170 * step) / 12, y + (10 * step) / 12);
    await page.waitForTimeout(40);
  }
  await page.mouse.up();
  await hand.atRest();
  await visitor.keep('carried');
  const carried = apart(await module(), from);
  check(carried > 50, 'a rack is carried by its handle', { mm: Math.round(carried) });
  check(
    (await cableCount(visitor)) === cables && !(await looseCables(visitor)).length,
    'a carried rack keeps its cables',
  );
  await stepBack();
  await app.undo();
  await hand.atRest();
  check(apart(await module(), from) < 3, 'Undo sets a carried rack back');
}

/** A cabled module goes with its cables, and comes back with them. */
async function removeAModule({ check }: Walker, visitor: Visitor) {
  const { hand, page, app, stepBack } = visitor,
    cables = await cableCount(visitor),
    there = async () => (await hand.jacks()).some(({ thing }) => thing === 'atlantix');
  await stepBack();
  await hand.click(await hand.until(() => hand.place('module', 'atlantix'), 'Atlantix is not in sight'));
  await hand.until(
    async () => (await visitor.state()).selection.kind !== 'nothing',
    'a click does not choose a module',
  );
  await page.keyboard.press('Backspace');
  await app.saved(/^Removed /);
  await hand.atRest();
  const left = await cableCount(visitor);
  check(!(await there()) && left < cables, 'a removed module takes its cables along');
  check(!(await looseCables(visitor)).length, 'no cable hangs in the air after a module is removed');
  await app.undo();
  await hand.atRest();
  check((await there()) && (await cableCount(visitor)) === cables, 'one Undo brings a module back with its cables');
  await app.redo();
  await hand.atRest();
  check(!(await there()) && (await cableCount(visitor)) === left, 'Redo removes the module again');
}

export const patching: Walk = {
  about: 'Patching in 3D',
  async walk(walker) {
    const visitor = await walker.visit();
    await visitor.stepBack();
    // The ones that lie behind cables of the desk or at the edge of the view.
    for (const [thing, port] of [
      ['pam', 'out8'],
      ['vca', 'out3'],
      ['vca', 'out1'],
      ['metro', 'outA'],
    ] as const)
      walker.check(await takes(visitor, thing, port), `the jack ${thing} ${port} takes a cable`);
    await visitor.stepBack();
    await overTheDevice(walker, visitor);
    await visitor.stepBack();
    await carryTheRack(walker, visitor);
    await removeAModule(walker, visitor);
  },
};
