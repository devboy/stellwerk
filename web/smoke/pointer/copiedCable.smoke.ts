// A copy of a cable of the desk keeps its tags, also those no cable of the rack has.
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: a copied desk cable keeps its tag', startServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' }),
    app = studio(page);
  await page.goto(server.url);
  await app.see2D();
  const plug = page.locator('.rack2d-plug[data-cable-id="desk-cable-1"][data-side="to"]').first();
  await plug.click();
  await app.tagChosenCable('Outbound');
  await page.keyboard.press('Escape');
  await app.cableMenu.waitFor({ state: 'hidden' });

  await plug.hover();
  await page.keyboard.press('q');
  await app.patch(['maths', 'out3'], ['vca', 'in4']);
  await app.plugAt('vca', 'in4').click();
  await app.cableMenu.getByRole('button', { name: 'Remove Outbound' }).waitFor();
});
