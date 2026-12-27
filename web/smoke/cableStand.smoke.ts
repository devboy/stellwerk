// The cable holder used by the pointer alone, hung on either side of the rack and standing on the desk, with the built
// program: `make build VITE_TEST_HOOKS=1`.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PALETTE } from '../src/model/cableColor.ts';
import { studio } from './app.ts';
import { startEarlierServer } from './builtServer.ts';
import { scenario } from './scenario.ts';

/** As in the cables of the desk: 3D drawn in software takes many frames to come to rest. */
const HAPPENS_MS = 240_000;

type Point = { x: number; y: number };
type Studio = { atRest: boolean; hand: { kind: string }; place(kind: string, id?: string): Point | null };

const ask = (page: Page, colors: readonly string[]) =>
  page.evaluate(colors => {
    const at = (window as unknown as { __stellwerkTest: { studio(): Studio } }).__stellwerkTest.studio();
    const cables = colors.flatMap(color => at.place('holder', color) ?? []);
    return {
      atRest: at.atRest,
      holding: at.hand.kind === 'cable',
      cable: cables[cables.length >> 1] ?? null,
      steel: ['start', 'end'].flatMap(end => at.place('steel', end) ?? []),
    };
  }, colors);

scenario('the cable holder by the pointer', startEarlierServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D', studioEnvironment: true }),
    app = studio(page);
  // The room around the rack, without which nothing of the desk can be chosen, takes long to draw in software.
  page.setDefaultTimeout(HAPPENS_MS);
  await page.goto(server.url);
  await app.see2D();
  await page.keyboard.press('v');
  await app.seeIn3D();

  const menu = page.getByRole('group', { name: 'Cable holder' }),
    look = () => ask(page, PALETTE);
  const rest = async () => {
    const end = Date.now() + HAPPENS_MS;
    for (;;) {
      const now = await look();
      if (now.atRest) return now;
      assert.ok(Date.now() < end, 'the picture does not come to rest');
      await page.waitForTimeout(200);
    }
  };
  /** Clicks a bare end of the steel: the rack may hide one of them. */
  const choose = async (state: string) => {
    await page.keyboard.press('Escape');
    for (const { x, y } of (await rest()).steel) {
      await page.mouse.click(x, y);
      if (
        await menu.waitFor({ timeout: 20_000 }).then(
          () => true,
          () => false,
        )
      )
        return;
      await page.keyboard.press('Escape');
    }
    assert.fail(`${state}: a click on the steel does not choose the holder`);
  };
  const takes = async (state: string) => {
    await page.keyboard.press('Escape');
    const { cable } = await rest();
    assert.ok(cable, `${state}: no cable of the holder is in view`);
    await page.mouse.click(cable.x, cable.y);
    await page.waitForFunction(
      () =>
        (window as unknown as { __stellwerkTest: { studio(): Studio } }).__stellwerkTest.studio().hand.kind === 'cable',
      undefined,
      { timeout: HAPPENS_MS },
    );
    await page.keyboard.press('Escape');
  };
  const press = async (name: string, done: RegExp) => {
    await menu.getByRole('button', { name }).click();
    await app.saved(done);
  };

  await takes('at the left');
  await choose('at the left');
  await press('Other side', /^Hung the cable holder on the other side/);
  await takes('at the right');
  await choose('at the right');
  await press('Stand on the desk', /^Stood the cable holder on the desk/);
  await takes('standing');
  await choose('standing');

  // Carried by the pointer over the desk in front of the rack's right end, where the pointer is taken to hold it. The hand
  // keeps it over a spot that has no room, so try spots until one takes it.
  const moved = page
      .locator('.notice-place')
      .getByText(/^Moved the Cable holder/)
      .first(),
    held = { x: 740, y: 470 };
  await page.mouse.move(held.x, held.y);
  await page.keyboard.press('g');
  await page.mouse.move(held.x + 1, held.y);
  for (const [dx, dy] of [
    [40, 30],
    [-30, 60],
    [60, 90],
    [20, 0],
    [0, -30],
  ] as const) {
    await page.mouse.move(held.x + dx, held.y + dy, { steps: 8 });
    await page.mouse.down();
    await page.mouse.up();
    if (
      await moved.waitFor({ timeout: 20_000 }).then(
        () => true,
        () => false,
      )
    )
      break;
  }
  await moved.waitFor();
  await takes('moved');
  await choose('moved');
  await press('Hang on the rack', /^Hung the cable holder on the rack/);
  await takes('hung again');
  await choose('hung again');
});
