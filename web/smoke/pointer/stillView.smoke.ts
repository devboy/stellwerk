// Taking a cable moves nothing in the flat view: what one aims at stays under the pointer.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: the flat view stays as it is while a cable is in hand', startServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' }),
    app = studio(page);
  await page.goto(server.url);
  await app.see2D();
  const jack = page.getByTestId('rack2d').getByTestId('rack-port-maths-out3').first(),
    before = await app.restingPlace(jack);
  await page.keyboard.press('c');
  await page.getByText('Put back', { exact: true }).waitFor();
  assert.deepEqual(await app.restingPlace(jack), before);
});
