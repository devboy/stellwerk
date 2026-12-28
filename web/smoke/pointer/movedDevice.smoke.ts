// A device dragged in the flat view stands in 3D where it was put, also while the desk still folds from one to the other.
import assert from 'node:assert/strict';
import { DESK_GRID } from '../../src/generated/contracts.ts';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

// There and back: a view that notes the old place shows it after the move there.
const MOVES = 2,
  DEVICE = 'tr-1000',
  DRAG_PX = 40,
  /** The switch follows the drop sooner or later, so that it also meets a save that is still under way. */
  PAUSES_MS = [0, 300];

scenario(
  'pointer: 3D shows a device where the flat view has put it',
  startServer,
  async (server, newProfile) => {
    const { page } = await newProfile(
        // As little as can be drawn: each move folds the desk twice, which takes many frames, seconds each in software.
        { sharpness3D: 'lighter', cables: 'none' },
        { viewport: { width: 480, height: 360 } },
      ),
      app = studio(page),
      hand = handIn3D(page),
      device = page.getByTestId('rack2d').locator(`[data-thing-id="${DEVICE}"]`);

    // The views fold into each other only with animations on. They are on for the folds alone: with them, all else takes
    // minutes where 3D is drawn in software.
    const animations = async () => {
      await page.getByRole('button', { name: 'Display' }).click();
      await page.getByRole('switch', { name: 'Animations' }).click();
      await page.keyboard.press('Escape');
    };
    const storedX = async () => {
      const { desks } = (await (await fetch(`${server.url}api/desks`)).json()) as {
        desks: { desk: { things: { id: string; place: { x: number } }[] } }[];
      };
      return desks[0]!.desk.things.find(({ id }) => id === DEVICE)!.place.x;
    };
    /** Where 3D shows the device, once it has come there from the plan and everything rests. */
    const shownX = async () => {
      await page.locator('.rack3d-layer--shown:not([data-folding])').waitFor();
      const jack = await hand.until(async () => {
        const { atRest, jacks } = await hand.report();
        return atRest && jacks.find(({ key }) => key.startsWith(`${DEVICE}\u0000`));
      }, 'the device did not come to rest in 3D');
      return jack.world[0]!;
    };
    await page.goto(server.url);
    await app.seeIn3D();
    // What is drawn for the first time can arrive late and arrange the desk once more, which would put the first move
    // right; the second one shows the fault then.
    await app.seeAllLoaded();
    const shown = await shownX(),
      stored = await storedX();
    const stale: number[] = [];
    for (let move = 1; move <= MOVES; move += 1) {
      await animations();
      await page.keyboard.press('v');
      await page.locator('.rack3d-layer--shown').waitFor({ state: 'detached' });
      await app.see2D();
      await animations();
      const before = await storedX(),
        at = await app.restingPlace(device);
      await page.mouse.click(at.x, at.y);
      const { x, y } = await app.restingPlace(
          page.getByTestId('rack2d').getByRole('button', { name: 'Move', exact: true }),
        ),
        aside = move % 2 ? DRAG_PX : -DRAG_PX;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + aside, y, { steps: 4 });
      await page.mouse.up();
      // The hand is empty again: the drop is on its way to being stored.
      await page.getByTestId('desk-from-above').waitFor({ state: 'detached' });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(PAUSES_MS[move % PAUSES_MS.length]!);
      await animations();
      await page.keyboard.press('v');
      await app.seeIn3D();
      await animations();
      const seen = await shownX(),
        now = await storedX();
      assert.notEqual(now, before, `move ${move} was not stored`);
      if (Math.abs(seen - shown - (now - stored) * DESK_GRID.stepMm) > 1) stale.push(move);
    }
    assert.deepEqual(stale, [], `3D showed an old place after ${stale.length} of ${MOVES} moves: ${stale.join(', ')}`);
  },
  'only chip',
);
