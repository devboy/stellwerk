// A cable is taken from the holder with the pointer, in 3D.
import { studio } from '../app.ts';
import { startSmallServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: a click on the holder takes a cable', startSmallServer, async (server, newProfile) => {
  const { page } = await newProfile(),
    hand = handIn3D(page);
  await page.goto(server.url);
  await studio(page).seeIn3D();
  await hand.atRest();
  const cable = await hand.until(() => hand.place('holder', '#e7bb68'), 'no cable of the holder is in sight');
  await hand.click(cable);
  await hand.until(async () => (await hand.report()).holding, 'the click on the holder took no cable');
  await page.keyboard.press('Escape');
  await hand.emptied();
});
