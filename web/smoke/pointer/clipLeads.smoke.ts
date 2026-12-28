// Clip leads on a Pulsar-23: two share a pin, taken from the holder and clicked from pin to pin in 2D. The key takes one
// from the pin under the pointer, in 2D and in 3D.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startSmallEarlierServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: two clip leads share a pin of a Pulsar-23', startSmallEarlierServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    app = studio(page);
  await page.goto(server.url);
  await app.see2D();
  await app.putOnDesk('PULSAR-23');
  await page.keyboard.press('0');

  const pin = (name: string) =>
    page.getByRole('button', { name: `SOMA Laboratory PULSAR-23, pin ${name}`, exact: true });
  const clip = page.getByRole('button', { name: /^Take a clip lead, colour 1,/ });
  for (const other of ['BD TRIG', 'SD TRIG']) {
    await clip.click();
    await page.getByText('Click a pin').waitFor();
    // The lead that is in lies across the pin it shares: with a lead in the hand the pin goes before it.
    await pin('CLOCK 16').click({ force: true });
    await page.getByText('Click the other pin').waitFor();
    await pin(other).click({ force: true });
    // The menu of the cable that was just saved; the next one is taken once it is gone.
    const menu = page.getByTestId('rack2d').getByTestId('cable-menu');
    await menu.getByText('clip lead, pin to pin').waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
  }

  const rows = page.getByTestId('patch-sheet').getByRole('region', { name: 'On the desk' }).locator('.k-row');
  const listed = async (count: number) => {
    await page.keyboard.press('p');
    await rows.nth(count - 1).waitFor();
    const lines = await rows.allTextContents();
    await page.keyboard.press('Escape');
    await rows.first().waitFor({ state: 'hidden' });
    return lines;
  };
  const both = await listed(2);
  assert.equal(both.length, 2);
  for (const [index, other] of ['BD TRIG', 'SD TRIG'].entries()) {
    assert.match(both[index]!, new RegExp(`CLOCK 16 → PULSAR-23, ${other}`));
    assert.match(both[index]!, /clip lead, pin to pin/);
  }

  await app.undo();
  const left = await listed(1);
  assert.equal(left.length, 1);
  assert.match(left[0]!, /BD TRIG/);
});

scenario(
  'pointer: the key takes a clip lead from the pin under the pointer',
  startSmallEarlierServer,
  async (server, newProfile) => {
    const { page } = await newProfile(FLAT),
      app = studio(page),
      hand = handIn3D(page);
    await page.goto(server.url);
    await app.see2D();
    await app.putOnDesk('PULSAR-23');
    await page.keyboard.press('0');
    const pulsar = (await app.gearOnDesk().getAttribute('data-thing-id'))!,
      lead = page.getByText('Click the other pin');

    await page
      .getByRole('button', { name: 'SOMA Laboratory PULSAR-23, pin CLOCK 16', exact: true })
      .hover({ force: true });
    await page.keyboard.press('c');
    await lead.waitFor();
    await page.keyboard.press('Escape');
    await lead.waitFor({ state: 'hidden' });

    // The device just put there is chosen, and its menu would lie over its pins.
    await page.keyboard.press('Escape');
    await app.changeTo3D();
    await page.keyboard.press('0');
    await hand.atRest();
    await hand.pointAt((await hand.settled(pulsar, 'clock16')).at);
    await hand.takeCable();
    // The hint is that of a clip lead from a pin, not of a loose cable.
    await lead.waitFor();
  },
);
