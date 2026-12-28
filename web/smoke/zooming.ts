// Coming closer in the flat view with the pointer, and where the view is then.
import type { Locator, Page } from 'playwright-core';

/** Where the flat view's camera has come to rest. */
export const camera = (page: Page) =>
  page.locator('.rack2d-scene').evaluate(async scene => {
    let seen = '';
    for (let still = 0; still < 30; still = scene.style.transform === seen ? still + 1 : 0) {
      seen = scene.style.transform;
      await new Promise(requestAnimationFrame);
    }
    return seen;
  });

export async function middle(element: Locator) {
  const { x, y, width, height } = (await element.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2, width };
}

/** A trackpad pinch as the browser reports it: the wheel turned with Ctrl, negative to come closer. */
export async function pinch(page: Page, at: { x: number; y: number }, turn: number, times: number) {
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down('Control');
  for (let step = 0; step < times; step++) await page.mouse.wheel(0, turn);
  await page.keyboard.up('Control');
  return camera(page);
}
