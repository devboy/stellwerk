// A device that leaves the desk or comes back to it in one view is gone or there in the other, with nothing left behind.
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: the views switch after a device left the desk', startServer, async (server, newProfile) => {
  const { page } = await newProfile(),
    app = studio(page),
    hand = handIn3D(page),
    device = page.locator('[data-thing-kind="gear"]');
  await page.goto(server.url);
  await app.seeIn3D();
  await hand.atRest();
  /** Only a moving change of view holds on to what moves; everything else is quicker without. */
  const animations = async () => {
    await page.getByRole('button', { name: 'Display' }).click();
    await page.getByRole('switch', { name: 'Animations' }).click();
    await page.keyboard.press('Escape');
  };

  const switchTo = async (see: () => Promise<unknown>) => {
    await page.keyboard.press('v');
    await see();
  };
  const to2D = () => switchTo(app.see2D),
    to3D = async () => {
      await switchTo(app.seeIn3D);
      await hand.atRest();
    };
  const gone = () => device.waitFor({ state: 'detached' });
  /** By its menu, which the flat view has on a corner of its outline, where no knob or jack is, and 3D by the key. */
  const takeOff = async () => {
    await page.getByRole('button', { name: 'Take off the desk' }).click();
    await app.saved(/^Took/);
  };

  // Taken off in the flat view, and back by undo.
  await animations();
  await to2D();
  await device.click({ position: { x: 4, y: 4 } });
  await takeOff();
  await gone();
  await to3D();
  await animations();
  await app.undo();
  await to2D();
  await device.waitFor();
  await to3D();

  // Taken off in 3D, and another put there in the flat view.
  const off = page.getByRole('button', { name: 'Take off the desk' });
  // Between the knobs near the front of the device, as it is framed with the rack.
  for (const at of [
    { x: 760, y: 560 },
    { x: 720, y: 548 },
    { x: 830, y: 570 },
  ]) {
    await hand.click(at);
    if (
      await off.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      )
    )
      break;
  }
  await takeOff();
  await to2D();
  await gone();
  await app.putOnDesk('TR-1000');
  await to3D();
});
