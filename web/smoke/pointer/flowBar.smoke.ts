// The bar under the signal flow shows every tag whole and keeps off the modules, however many there are.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: every tag of the signal flow is whole', startServer, async (server, newProfile) => {
  // The signal flow is drawn in 3D, which is built meanwhile.
  const { page } = await newProfile({ view: '2D' }),
    app = studio(page),
    hand = handIn3D(page);
  await page.goto(server.url);
  await app.see2D();
  // More tags than one line of the widest window holds.
  await page.locator('.rack2d-plug[data-cable-id="desk-cable-1"][data-side="to"]').first().click();
  for (let number = 10; number < 24; number += 1) await app.tagChosenCable(`Tag ${number}`);
  await page.keyboard.press('Escape');
  await app.cableMenu.waitFor({ state: 'hidden' });
  await page.keyboard.press('x');
  const chips = page.getByRole('list', { name: 'Tags' }).getByRole('button');
  await chips.first().waitFor();
  await page.locator('.signal-name').filter({ visible: true }).first().waitFor({ timeout: 120_000 });
  for (const [width, height] of [
    [1440, 900],
    [800, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await hand.until(async () => (await cut()) === '', `tags are cut off or names under the bar at ${width} px`);
    await chips.last().click();
    assert.equal(await chips.last().getAttribute('aria-pressed'), 'true');
    await chips.last().click();
  }

  /** What is cut off or covered, by name; empty if all is well. */
  function cut() {
    return page.evaluate(() => {
      const bar = document.querySelector('.signal-choices')!.getBoundingClientRect(),
        outside = [...document.querySelectorAll('.signal-tags button')].filter(chip => {
          const box = chip.getBoundingClientRect();
          return (
            box.left < Math.max(0, bar.left) ||
            box.right > Math.min(innerWidth, bar.right) ||
            box.top < bar.top ||
            box.bottom > bar.bottom
          );
        }),
        under = [...document.querySelectorAll<HTMLElement>('.signal-name')].filter(
          name =>
            name.style.visibility === 'visible' && name.firstElementChild!.getBoundingClientRect().bottom > bar.top,
        );
      return [...outside, ...under].map(element => element.textContent).join();
    });
  }
});
