// The published page on a phone, used with fingers alone: `make site` below /stellwerk/.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { FEEDBACK } from '../src/workbench/addresses.ts';
import { studio } from './app.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/** Two fingers that move apart around a point. */
async function spread(page: Page, x: number, y: number) {
  const touch = await page.context().newCDPSession(page);
  const fingers = (apart: number) => [
    { x: x - apart, y, id: 1 },
    { x: x + apart, y, id: 2 },
  ];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(30) });
  for (let apart = 45; apart <= 150; apart += 15)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(apart) });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
}

scenario(
  'browser mode, on a phone',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const { page, quiet } = await newProfile({}, PHONE),
      app = studio(page);
    const name = page.locator('.phone-bar h1 button'),
      list = page.getByRole('dialog', { name: 'Look at' }),
      named = (text: string) => name.getByText(text, { exact: true }).waitFor();
    /** Opens the list under the name and takes the line of one of its groups that is called so. */
    const choose = async (group: string, line: string) => {
      await name.tap();
      await list.getByRole('region', { name: group }).getByRole('button', { name: line }).tap();
      await list.waitFor({ state: 'detached' });
    };

    await page.goto(site.url);
    await app.seeIn3D();
    await named('Night Shift');

    // The small rack first: software draws the big desk far slower than any phone.
    await page.getByRole('radio', { name: '2D' }).tap();
    await app.see2D();
    // The fingers reach the flat view once the 3D one has folded away from over it.
    await page.locator('.rack3d-layer--shown').waitFor({ state: 'detached' });
    const module = page.getByTestId('rack2d').locator('.rack2d-module').first();
    const before = (await module.boundingBox())!.width;
    await spread(page, 195, 420);
    // Two fingers spread bring the flat rack closer.
    await page.waitForFunction(
      narrow => document.querySelector('[data-testid="rack2d"] .rack2d-module')!.getBoundingClientRect().width > narrow,
      before * 1.5,
    );

    await page.getByRole('radio', { name: '3D' }).tap();
    await app.seeIn3D();

    await page.getByRole('radio', { name: '2D' }).tap();
    await app.see2D();
    await choose('Examples', 'Vile Tensor');
    await named('Vile Tensor Synths');
    await choose('On this desk', 'Vile Tensor Drums');
    await named('Vile Tensor Drums');

    await name.tap();
    const feedback = list.getByRole('link', { name: 'Leave feedback' });
    assert.equal(await feedback.getAttribute('href'), FEEDBACK);
    await feedback.tap({ trial: true });

    await quiet();
  },
);
