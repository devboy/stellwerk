// The paths everybody takes, on the published page and with the pointer: `make site` below /stellwerk/. What the scenarios
// of browserMode.smoke.ts and firstLook.smoke.ts have is not here again.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { studio } from './app.ts';
import { FLAT } from './profile.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

// 3D comes last: built behind the flat view from the start, it would take the processor from all before.
scenario(
  'main paths',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const { page, quiet } = await newProfile(FLAT),
      app = studio(page);
    await page.goto(site.url);
    await app.see2D();
    // The devices and their cables follow the rack.
    await app.gearOnDesk().waitFor();
    await app.addModule('Steppy');
    const { cables } = await app.rack();
    await page.keyboard.press('c');
    await app.patch(['maths', 'out3'], ['vca', 'in4']);
    // The cable just plugged in is the chosen one.
    await app.tagChosenCable('Walk');
    await page.keyboard.press('Escape');
    await app.cableMenu.waitFor({ state: 'hidden' });
    const mine = await app.rack();
    assert.equal(mine.cables, cables + 1);

    await quiet();
    await page.reload();
    await app.see2D();
    await app.gearOnDesk().waitFor();
    assert.deepEqual(await app.rack(), mine);
    await app.press(app.plugAt('vca', 'in4'));
    await app.cableMenu.getByText('Walk').waitFor();
    await page.keyboard.press('Escape');

    const other = await newProfile(FLAT),
      visitor = studio(other.page);
    await other.page.goto(await app.copyLink());
    await visitor.seeLinkedRack();
    await visitor.gearOnDesk().waitFor();
    assert.deepEqual(await visitor.rack(), mine);
    await other.close();

    await app.changeTo3D();
  },
);
