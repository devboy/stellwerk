// Taking a cable moves nothing in the flat view: what one aims at stays under the pointer.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

const WINDOWS = [
  { width: 900, height: 640 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
];

/** Where every jack of the rack and its gear is on screen, once nothing moves any more. */
const jacks = (page: Page) =>
  page.evaluate(async () => {
    const measure = () =>
      JSON.stringify(
        [...document.querySelectorAll('[data-testid^="rack-port-"]:not([data-testid^="rack-port-speakers-"])')].map(
          jack => {
            const { x, y, width } = jack.getBoundingClientRect();
            return [jack.getAttribute('data-testid'), x, y, width];
          },
        ),
      );
    let seen = measure();
    for (let still = 0; still < 30;) {
      await new Promise(requestAnimationFrame);
      const now = measure();
      still = now === seen ? still + 1 : 0;
      seen = now;
    }
    return seen;
  });

scenario('pointer: the flat view stays as it is while a cable is in hand', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    app = studio(page),
    jack = (id: string) => page.getByTestId('rack2d').getByTestId(`rack-port-${id}`).first(),
    speaker = page.locator('[data-testid^="rack-port-speakers-"]').first(),
    inHand = page.getByText('Put back', { exact: true });
  await page.goto(server.url);
  await app.see2D();

  for (const size of WINDOWS) {
    await page.setViewportSize(size);
    await page.keyboard.press('0');
    const before = await jacks(page);
    await jack('maths-out3').hover();
    await page.keyboard.press('c');
    await speaker.waitFor({ state: 'attached' });
    assert.equal(await jacks(page), before, `taking a cable at ${size.width}×${size.height}`);
    await page.mouse.down();
    await page.mouse.up();
    assert.equal(await jacks(page), before, `plugging one end at ${size.width}×${size.height}`);
    await jack('maths-ch2Signal').click();
    await inHand.waitFor({ state: 'detached' });
    await app.undo();
  }
});
