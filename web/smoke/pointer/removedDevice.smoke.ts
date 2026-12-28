// A device taken off the desk in the flat view is let go of by 3D: the switch back throws nothing.
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: the views switch after a device left the desk', startServer, async (server, newProfile) => {
  const { page } = await newProfile(),
    app = studio(page),
    device = page.locator('[data-thing-kind="gear"]');
  await page.goto(server.url);
  await app.seeIn3D();
  await handIn3D(page).atRest();
  // Only moving views hold on to what moves. Switched on once 3D is open: opening it with them takes minutes where it is
  // drawn in software.
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('switch', { name: 'Animations' }).click();
  await page.keyboard.press('Escape');

  await page.keyboard.press('v');
  await app.see2D();
  // A corner of its outline, where no knob or jack is.
  await device.click({ position: { x: 4, y: 4 } });
  await page.getByRole('button', { name: 'Take off the desk' }).click();
  await app.saved(/^Took/);
  await device.waitFor({ state: 'detached' });
  await page.keyboard.press('v');
  await app.seeIn3D();
  await handIn3D(page).atRest();
});
