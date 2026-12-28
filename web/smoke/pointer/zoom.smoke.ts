// The flat view zoomed with the pointer, and worked in while it is close.
import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

/** Where the flat view's camera has come to rest. */
const camera = (page: Page) =>
  page.locator('.rack2d-scene').evaluate(async scene => {
    let seen = '';
    for (let still = 0; still < 30; still = scene.style.transform === seen ? still + 1 : 0) {
      seen = scene.style.transform;
      await new Promise(requestAnimationFrame);
    }
    return seen;
  });

async function middle(element: Locator) {
  const { x, y, width, height } = (await element.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2, width };
}

/** A trackpad pinch as the browser reports it: the wheel turned with Ctrl, negative to come closer. */
async function pinch(page: Page, at: { x: number; y: number }, turn: number, times: number) {
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down('Control');
  for (let step = 0; step < times; step++) await page.mouse.wheel(0, turn);
  await page.keyboard.up('Control');
  return camera(page);
}

scenario('pointer: the flat view zooms, and is worked in close up', startServer, async (server, newProfile) => {
  const { page, quiet } = await newProfile({ view: '2D' }),
    app = studio(page),
    flat = page.getByTestId('rack2d'),
    jack = (id: string) => flat.getByTestId(`rack-port-pam-${id}`),
    bluebox = flat.locator('.rack2d-module[data-instance-id="bluebox"]');
  await page.goto(server.url);
  await app.see2D();
  await app.gearOnDesk().first().waitFor();
  // The view is framed anew with each thing that comes to the desk.
  await quiet();
  const whole = await camera(page);

  const found = await middle(jack('out4'));
  const closest = await pinch(page, found, -30, 30),
    there = await middle(jack('out4'));
  assert.ok(Math.hypot(there.x - found.x, there.y - found.y) < 2, 'the jack stays under the pointer');
  assert.ok(there.width > 60, `a jack of ${there.width} px`);
  assert.equal(await pinch(page, found, -30, 3), closest, 'there is a nearest view');
  const scale = (of: string) => of.split('scale')[1];
  assert.equal(scale(await pinch(page, found, 30, 40)), scale(whole), 'and none farther than the whole');

  const [from, to] = [await middle(jack('out4')), await middle(jack('cvIn1'))];
  await pinch(page, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, -20, 7);
  // With the mouse at the jacks' places: the cables that hang across them are no more in the way than for a hand.
  const [out, input] = [await middle(jack('out4')), await middle(jack('cvIn1'))];
  await page.mouse.move(out.x, out.y);
  await page.keyboard.press('c');
  await page.mouse.click(input.x, input.y);
  await app.saved(/^Added cable/);

  // The new cable's menu opens a moment later. It stands where it is, so it is closed before anything under it is wanted.
  await app.cableMenu.waitFor();
  await page.keyboard.press('Escape');
  await app.cableMenu.waitFor({ state: 'detached' });
  const button = (name: string) => page.getByTestId('zoom-control').getByRole('button', { name, exact: true });
  await button('Fit everything').click();
  // Only the cables of what is selected, so that none lies on the module or its grip.
  await page.keyboard.press('k');
  const stood = await app.placeOf('bluebox'),
    shown = await pinch(page, await middle(bluebox), -20, 6);
  await bluebox.locator('.rack2d-title-strip').click();
  const grip = await middle(flat.getByRole('button', { name: 'Pick up' }));
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x + 2 * 5.08 * parseFloat(scale(shown)!.slice(1)), grip.y, { steps: 8 });
  await page.mouse.up();
  await app.standsAt('bluebox', { rowId: stood.rowId, xHp: stood.xHp + 2 });

  // Fit shows all there is on the desk first, and pressed again the rack at hand.
  await page.keyboard.press('Escape');
  const window = page.viewportSize()!;
  const inSight = async (things: Locator) => {
    await camera(page);
    for (const thing of await things.all()) {
      const { x, y, width, height } = (await thing.boundingBox())!;
      if (x < 0 || y < 0 || x + width > window.width || y + height > window.height) return false;
    }
    return true;
  };
  await button('Fit everything').click();
  assert.ok((await inSight(flat.locator('.rack2d-module'))) && (await inSight(app.gearOnDesk())), 'all on the desk');
  const everything = await camera(page);
  await button('Fit this rack').click();
  assert.ok(await inSight(flat.locator('.rack2d-module')), 'the rack at hand');
  assert.notEqual(await camera(page), everything);

  // The control and the time line never share a place.
  for (const size of [window, { width: 1440, height: 900 }, { width: 800, height: 640 }]) {
    await page.setViewportSize(size);
    await page.keyboard.press('z');
    const line = page.locator('.timeline');
    await line.waitFor();
    await page
      .getByTestId('zoom-control')
      .evaluate(control => Promise.all(control.getAnimations().map(a => a.finished)));
    for (const part of await line.locator(':scope > *').all()) {
      const [a, b] = [(await part.boundingBox())!, (await page.getByTestId('zoom-control').boundingBox())!];
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      assert.ok(apart, `the control lies on the time line at ${size.width} px`);
    }
    const before = await camera(page);
    await button('Zoom in').click();
    assert.notEqual(await camera(page), before, 'the control works beside the time line');
    await page.keyboard.press('z');
    await line.waitFor({ state: 'detached' });
  }
  await page.setViewportSize(window);
  await page.keyboard.press('0');

  const left = await pinch(page, await middle(bluebox), -20, 6);
  await page.keyboard.press('v');
  await app.seeIn3D();
  await flat.waitFor({ state: 'detached' });
  await page.keyboard.press('v');
  await app.see2D();
  assert.equal(await camera(page), left, 'the view is where it was left');

  // With a cable in hand the button still fits, and leaves the cable its colour; the key 0 colours it and moves nothing.
  const inHand = page.getByRole('group', { name: 'Colour' }),
    chosen = () => inHand.locator('[aria-pressed="true"]').getAttribute('aria-label');
  await pinch(page, await middle(jack('out5')), -30, 8);
  await page.keyboard.press('c');
  await jack('out5').click();
  const colour = await chosen(),
    close = await camera(page);
  await button('Fit everything').click();
  assert.ok((await inSight(flat.locator('.rack2d-module'))) && (await inSight(app.gearOnDesk())), 'all with a cable');
  assert.notEqual(await camera(page), close);
  assert.equal(await chosen(), colour, 'the cable keeps its colour');
  await pinch(page, await middle(jack('out5')), -30, 8);
  const held = await camera(page);
  await page.keyboard.press('0');
  await inHand.locator('[aria-label="Colour 10, black"][aria-pressed="true"]').waitFor();
  assert.equal(await camera(page), held, 'the key moves nothing');
});
