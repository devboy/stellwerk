// The published page, as anyone first meets it: `make site` below /stellwerk/.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import desk from '../../data/examples/night-shift/desk.json' with { type: 'json' };
import begun from '../../data/examples/night-shift/rack.json' with { type: 'json' };
import live from '../../data/examples/vile-tensor/desk.json' with { type: 'json' };
import { FEEDBACK } from '../src/workbench/addresses.ts';
import { studio } from './app.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

const idsOf = (rack: { instances: { id: string }[] }) => rack.instances.map(({ id }) => id).sort();
const devicesOn = ({ things }: { things: { gear?: string }[] }) => things.filter(({ gear }) => gear).length;
const devices = devicesOn(desk);

/** The patch guide opens and goes on: once it took the whole app down on a rack with nothing beside it. */
async function followGuide(page: Page) {
  const guide = page.getByTestId('planning-guide');
  await page.keyboard.press('t');
  await guide.getByText(/^1 of /).waitFor();
  await page.keyboard.press('ArrowRight');
  await guide.getByText(/^2 of /).waitFor();
  await page.keyboard.press('Escape');
  await guide.waitFor({ state: 'detached' });
}

/** About offers the way to the feedback issue, where a pointer can reach it. */
async function findFeedback(page: Page) {
  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'About Stellwerk' }).click();
  const link = page.getByRole('link', { name: 'Leave feedback' });
  assert.equal(await link.getAttribute('href'), FEEDBACK);
  await link.click({ trial: true });
  await page.getByRole('dialog', { name: 'Stellwerk' }).getByRole('button', { name: 'Close' }).click();
  await link.waitFor({ state: 'detached' });
}

/** Leaves what someone has here who kept something, but no rack, before examples were kept with the first change. */
const keptSomething = (page: Page) =>
  page.addInitScript(() => {
    const opening = indexedDB.open('stellwerk', 2);
    opening.onupgradeneeded = () => {
      for (const store of ['records', 'pictures', 'answers']) opening.result.createObjectStore(store);
    };
    opening.onsuccess = () => {
      const writing = opening.result.transaction('records', 'readwrite');
      writing.objectStore('records').put('{}', 'passport/earlier');
      writing.oncomplete = () => opening.result.close();
    };
  });

scenario(
  'browser mode, a new visitor',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const { page, quiet } = await newProfile(),
      app = studio(page);
    await page.goto(site.url);
    await app.seeIn3D();
    // Behind the module search the studio stays to be seen and reached: the room's own light does the dimming.
    await page.keyboard.press('a');
    const search = page.getByTestId('module-search');
    await search.waitFor();
    assert.equal(await search.evaluate(over => getComputedStyle(over).pointerEvents), 'none');
    await page.keyboard.press('Escape');
    await search.waitFor({ state: 'detached' });
    await findFeedback(page);
    await app.changeTo2D();
    await findFeedback(page);
    assert.deepEqual(await app.modulesShown(), idsOf(begun));
    await app
      .gearOnDesk()
      .nth(devices - 1)
      .waitFor();
    await followGuide(page);

    // The first change keeps all of it, the desk as well.
    const { to } = await app.moveElsewhere('grit');
    await app.seeAllLoaded();
    await quiet();
    await page.reload();
    await app.standsAt('grit', to);
    assert.deepEqual(await app.modulesShown(), idsOf(begun));
    // The devices follow the rack.
    await app
      .gearOnDesk()
      .nth(devices - 1)
      .waitFor();
  },
);

scenario(
  'browser mode, an earlier visitor',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const first = await newProfile({ view: '2D' }),
      app = studio(first.page);

    await keptSomething(first.page);
    await first.page.goto(site.url);
    await app.see2D();
    // The same rack as somebody new finds, but nothing beside it.
    assert.deepEqual(await app.modulesShown(), idsOf(begun));
    assert.equal(await app.gearOnDesk().count(), 0);
    await followGuide(first.page);

    const { from, to } = await app.moveElsewhere('grit');
    assert.notDeepEqual(to, from);
    await app.undo();
    await app.standsAt('grit', from);
    await app.redo();
    await app.standsAt('grit', to);

    await app.seeAllLoaded();
    await first.quiet();
    await first.page.reload();
    await app.standsAt('grit', to);

    await app.addModule('Steppy');
    const rack = await app.rack();
    assert.equal(rack.modules.length, begun.instances.length + 1);

    // Looking in 2D at once is enough: the other scenario has seen 3D.
    const link = await app.copyLink(),
      second = await newProfile({ view: '2D' }),
      visitor = studio(second.page);
    await second.page.goto(link);
    await visitor.seeLinkedRack();
    assert.deepEqual(await visitor.rack(), rack);
    assert.equal(await visitor.gearOnDesk().count(), 0, 'the devices of the visitor stand beside a rack from a link');

    // Gear stands beside the rack, in the same order of Undo, and is still there after a reload.
    await app.putOnDesk('Octatrack MKII');
    await app.undo();
    await app.gearOnDesk().waitFor({ state: 'detached' });
    await app.redo();
    await app.gearOnDesk().waitFor();
    await app.seeAllLoaded();
    await first.quiet();
    await first.page.reload();
    await app.gearOnDesk().waitFor();
  },
);

scenario(
  'browser mode, an example by its link',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const { page } = await newProfile({ view: '2D' }),
      app = studio(page);
    const atHand = page.getByTestId('rack-menu'),
      follow = () => page.evaluate(() => void (window.location.hash = '#example=vile-tensor'));
    await page.goto(`${site.url}#example=vile-tensor`);
    await app.saved(/^Vile Tensor is in your racks now/);
    await app
      .gearOnDesk()
      .nth(devicesOn(live) - 1)
      .waitFor();

    // What was there before is still one's own.
    await atHand.getByRole('button').click();
    await page.getByRole('menuitem', { name: begun.name }).waitFor();
    await page.keyboard.press('Escape');

    await follow();
    await app.saved(/^You have this already, as Vile Tensor Synths$/);

    await page.keyboard.press('Shift+A');
    await page.getByTestId('desk-choice').getByRole('button', { name: 'TR-1000' }).click();
    await app.saved(/^Added the TR-1000/);
    await follow();
    await atHand.getByRole('button', { name: 'Vile Tensor Synths 2, rack menu' }).waitFor();
    // The rack is at hand a moment before the desk it stands on.
    await app
      .gearOnDesk()
      .nth(devicesOn(live) - 1)
      .waitFor();
    assert.equal(await app.gearOnDesk().count(), devicesOn(live), 'the fresh copy has what the changed one was given');
  },
);
