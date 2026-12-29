// Clip leads on a Pulsar-23: two share a pin, taken from the holder and clicked from pin to pin in 2D. The key takes one
// from the pin under the pointer, in 2D and in 3D.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import type { Page } from 'playwright-core';
import { startSmallEarlierServer } from '../builtServer.ts';
import { apart, handIn3D } from '../hand.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

/**
 * Into the signal flow by its key, until it is there. A page can be at rest before anything has set off, so the cables
 * having left where they were comes first.
 */
async function enterFlow(page: Page, hand: ReturnType<typeof handIn3D>) {
  const lines = async () => JSON.stringify((await hand.report()).lines),
    before = await lines();
  await page.keyboard.press('x');
  await page.locator('.signal-layer').waitFor();
  await hand.until(async () => (await lines()) !== before, 'the cables stay where they were');
  await hand.atRest();
}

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

scenario(
  'pointer: the key takes a cable from a rear jack while the menu of a cable is up',
  startSmallEarlierServer,
  async (server, newProfile) => {
    const { page } = await newProfile(FLAT),
      app = studio(page),
      hand = handIn3D(page);
    await page.goto(server.url);
    await app.see2D();
    await app.putOnDesk('PULSAR-23');
    await page.keyboard.press('0');
    const pulsar = (await app.gearOnDesk().getAttribute('data-thing-id'))!;
    const jack = (name: string) =>
      page.getByRole('button', { name: `SOMA Laboratory PULSAR-23, jack 1/4 jack ${name}`, exact: true });

    // The device just put there is chosen; C is to take a loose cable from the holder.
    await page.keyboard.press('Escape');
    await page.keyboard.press('c');
    await page.getByText('Click a jack').waitFor();
    await app.press(jack('1'));
    await page.getByText('Click the other jack').waitFor();
    await app.press(jack('2'));
    await page.getByTestId('rack2d').getByTestId('cable-menu').waitFor();

    // The menu goes along into 3D, where the backs have risen for it.
    await app.changeTo3D();
    await page.keyboard.press('0');
    await page.getByLabel('Rack in 3D').getByTestId('cable-menu').waitFor();
    await hand.atRest();
    await hand.pointAt((await hand.settled(pulsar, 'jack3')).at);
    await hand.takeCable();
    await page.getByText('Click the other jack').waitFor();
  },
);

// The leads are plugged where 3D does not draw them, so they are first worked out while the flow is already opening.
// Then, in the flow, what has left its place for it takes a cable like anything else: a device, a module, the speakers.
scenario(
  'pointer: the signal flow entered from 2D has every lead on its whole way and takes a cable anywhere',
  startSmallEarlierServer,
  async (server, newProfile) => {
    const { page } = await newProfile(),
      app = studio(page),
      hand = handIn3D(page);
    await page.goto(server.url);
    await app.seeIn3D();
    await hand.atRest();
    // Only a change of view that moves leaves 3D holding the desk flat, away from where it belongs, which is what this is
    // about. Animations are on for that change alone: with them, all else takes minutes where 3D is drawn in software.
    const animations = async () => {
      await page.getByRole('button', { name: 'Display' }).click();
      await page.getByRole('switch', { name: 'Animations' }).click();
      await page.keyboard.press('Escape');
    };
    await animations();
    await app.changeTo2D();
    // The flat view takes no input until the fold to it has ended, which a slow runner draws for long.
    await page.locator('.rack3d-layer__below:not([inert])').waitFor();
    await animations();
    await app.putOnDesk('PULSAR-23');
    const pulsar = (await app.gearOnDesk().getAttribute('data-thing-id'))!;
    await page.keyboard.press('0');
    const pin = (name: string) =>
      page.getByRole('button', { name: `SOMA Laboratory PULSAR-23, pin ${name}`, exact: true });
    const clip = page.getByRole('button', { name: /^Take a clip lead, colour 1,/ }),
      menu = page.getByTestId('rack2d').getByTestId('cable-menu');
    // The flat view is still sliding to where it shows the whole desk.
    await app.restingPlace(pin('CLOCK 16'));
    for (const other of ['BD TRIG', 'SD TRIG']) {
      await clip.click();
      await page.getByText('Click a pin').waitFor();
      await pin('CLOCK 16').press('Enter');
      await page.getByText('Click the other pin').waitFor();
      await pin(other).press('Enter');
      await menu.waitFor();
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
    }
    await page.keyboard.press('c');
    await page.getByText('Click a jack').waitFor();
    for (const jack of ['Make Noise MATHS, jack 1', 'Speakers, Left'])
      await page.getByTestId('rack2d').getByRole('button', { name: jack, exact: true }).press('Enter');
    await menu.waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });

    /** Where the middle of each cable is, once the flow has moved them there. */
    const flow = async () => {
      await enterFlow(page, hand);
      const middles = (await hand.report()).lines.map(({ middle }) => middle);
      // The two leads at least.
      assert.ok(middles.length >= 2, `only ${middles.length} cables are drawn`);
      return middles;
    };
    const fromFlat = await flow();
    // Once more from 3D, which the flow goes back to 2D from: the leads are to lie where they lay.
    await page.keyboard.press('x');
    await app.see2D();
    await app.changeTo3D();
    await hand.atRest();
    const afresh = await flow();
    for (const middle of afresh)
      assert.ok(
        fromFlat.some(other => apart(middle, other) < 2),
        `a cable whose middle should be at ${middle} has it at ${fromFlat.join(' or ')}`,
      );

    const at = async (thing: string, port: string) => (await hand.settled(thing, port)).at;
    // From a pin that has leads to a free one; between two jacks on the back, which lies folded out; and from a module
    // that is patched to the other speaker.
    await hand.pointAt(await at(pulsar, 'clock16'));
    await hand.takeCable();
    await hand.click(await at(pulsar, 'hhtTrig'));
    await app.saved(/^Patched PULSAR-23, CLOCK 16 to PULSAR-23, HHT TRIG/);
    await hand.emptied();
    for (const [from, to, saved] of [
      [[pulsar, 'jack1'], [pulsar, 'jack3'], /^Patched PULSAR-23, 1\/4 jack 1 to PULSAR-23, 1\/4 jack 3/],
      [['maths', 'out2'], ['speakers', 'right'], /^Patched MATHS · 2 to Speakers, Right/],
    ] as const) {
      await hand.atRest();
      await page.mouse.move(5, 320);
      await hand.takeCable();
      await hand.click(await at(from[0], from[1]));
      await hand.click(await at(to[0], to[1]));
      await app.saved(saved);
      await hand.emptied();
    }
  },
);
