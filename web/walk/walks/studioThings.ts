import type { Jack } from '../../smoke/hand.ts';
import { prepare, scene } from '../scene.ts';
import type { Visitor } from '../visitor.ts';
import type { Walk, Walker } from '../walk.ts';

type Area = { left: number; right: number; top: number; bottom: number };
const meet = (one: Area, other: Area, room: number) =>
  one.left - room < other.right &&
  one.right + room > other.left &&
  one.top - room < other.bottom &&
  one.bottom + room > other.top;

/** Where the racks and devices are seen, by their jacks. */
function covered(jacks: readonly Jack[]): Area[] {
  const areas = new Map<string, Area>();
  for (const { thing, at } of jacks) {
    if (!at || thing === 'speakers') continue;
    const area = areas.get(thing) ?? { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    areas.set(thing, {
      left: Math.min(area.left, at.x),
      right: Math.max(area.right, at.x),
      top: Math.min(area.top, at.y),
      bottom: Math.max(area.bottom, at.y),
    });
  }
  return [...areas.values()];
}

/** Nothing of the studio stands over the edge of the desk. */
async function wholly({ check }: Walker, { page, hand }: Visitor, when: string) {
  await hand.atRest();
  const { desk, things } = await scene(page).onTheDesk();
  const over = things
    .map(({ name, box }) => ({
      name,
      mm: Math.round(
        Math.max(
          desk.min[0]! - box.min[0]!,
          box.max[0]! - desk.max[0]!,
          desk.min[2]! - box.min[2]!,
          box.max[2]! - desk.max[2]!,
        ),
      ),
    }))
    .filter(({ mm }) => mm > 2);
  check(!over.length, `the things of the studio stand wholly on the desk ${when}`, over);
}

/** Turning the view fades only what stands before a rack or a device. */
async function turn({ check }: Walker, visitor: Visitor) {
  const { page, hand, stepBack } = visitor,
    { width, height } = page.viewportSize()!;
  for (const way of [-56, 56]) {
    await stepBack();
    for (let step = 1; step <= 8; step++) {
      await page.mouse.move(720, 140);
      await page.mouse.down();
      await page.mouse.move(720 + way, 140, { steps: 10 });
      await page.mouse.up();
      await page.mouse.move(2, 500);
      await hand.atRest();
      const areas = covered(await hand.jacks());
      const needless = (await scene(page).fading()).filter(
        ({ opacity, wall, seen }) =>
          opacity < 0.99 &&
          !wall &&
          meet(seen, { left: 0, right: width, top: 0, bottom: height }, 0) &&
          !areas.some(area => meet(seen, area, 40)),
      );
      check(!needless.length, 'only what stands before a rack or a device fades', needless);
      await visitor.keep(`turned-${way < 0 ? 'left' : 'right'}-${step}`);
    }
  }
  await stepBack();
}

export const studioThings: Walk = {
  about: 'The studio around the desk',
  async walk(walker) {
    const visitor = await walker.visit({ prepare }),
      { page, app } = visitor;
    await turn(walker, visitor);
    await wholly(walker, visitor, 'of a new visitor');
    await page.keyboard.press('Shift+A');
    await page.getByPlaceholder('Name or maker').fill('beatstep');
    await page
      .getByTestId('desk-choice')
      .getByRole('button', { name: /BeatStep Pro/ })
      .first()
      .click();
    await app.saved(/^Added the BeatStep Pro/);
    await wholly(walker, visitor, 'with one device more');
    await app.undo();
    await wholly(walker, visitor, 'with that device gone again');
    await visitor.close();

    const large = await walker.visit({ prepare, hash: '#example=vile-tensor' });
    await turn(walker, large);
    await wholly(walker, large, 'of the large example');
  },
};
