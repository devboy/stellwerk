// A device taken off the desk in the flat view is let go of by 3D: the switch back throws nothing.
import { studio } from '../app.ts';
import { startSmallServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: the views switch after a device left the desk', startSmallServer, async (server, newProfile) => {
  const { page } = await newProfile(),
    app = studio(page),
    device = page.locator('[data-thing-kind="gear"]');
  await page.goto(server.url);
  await app.seeIn3D();
  await handIn3D(page).atRest();
  // Only a moving change of view holds on to what moves. Animations are on for the two changes alone: with them, all else
  // takes minutes where 3D is drawn in software.
  const animations = async () => {
    await page.getByRole('button', { name: 'Display' }).click();
    await page.getByRole('switch', { name: 'Animations' }).click();
    await page.keyboard.press('Escape');
  };

  await animations();
  await page.keyboard.press('v');
  await app.see2D();
  await animations();
  // A corner of its outline, where no knob or jack is.
  await device.click({ position: { x: 4, y: 4 } });
  await page.getByRole('button', { name: 'Take off the desk' }).click();
  await app.saved(/^Took/);
  await device.waitFor({ state: 'detached' });
  await animations();
  await page.keyboard.press('v');
  await app.seeIn3D();
  await animations();
  await handIn3D(page).atRest();
});
