// A speaker that a cable in hand can go to, but that is out of the flat view, is one click away.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: a chip at the edge leads to the speakers', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    app = studio(page),
    chip = page.getByRole('button', { name: /^Speakers [↖↑↗]/ });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(server.url);
  await app.see2D();
  await page.getByTestId('rack2d').getByTestId('rack-port-maths-out3').first().hover();
  await page.keyboard.press('c');
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press('?');
  await page.getByText('Show what is out of view').waitFor();
  await page.keyboard.press('Escape');
  await chip.click();
  await chip.waitFor({ state: 'detached' });
  await page.getByTestId('rack-port-speakers-left').click();
  await page.getByText('Put back', { exact: true }).waitFor({ state: 'detached' });
  assert.equal(await chip.count(), 0);
});
