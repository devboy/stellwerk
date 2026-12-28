// The flat view is zoomed, left for 3D and come back to.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startSmallServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';
import { camera, middle, pinch } from '../zooming.ts';

scenario('pointer: the flat view stays zoomed while 3D is looked at', startSmallServer, async (server, newProfile) => {
  const { page, quiet } = await newProfile(FLAT),
    app = studio(page),
    flat = page.getByTestId('rack2d'),
    bluebox = flat.locator('.rack2d-module[data-instance-id="bluebox"]');
  await page.goto(server.url);
  await app.see2D();
  await app.gearOnDesk().first().waitFor();
  // The view is framed anew with each thing that comes to the desk.
  await quiet();
  const left = await pinch(page, await middle(bluebox), -20, 6);
  await app.changeTo3D();
  await flat.waitFor({ state: 'detached' });
  await page.keyboard.press('v');
  await app.see2D();
  assert.equal(await camera(page), left, 'the view is where it was left');
});
