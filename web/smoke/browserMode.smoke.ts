// The published page, as anyone first meets it: `make site` below /stellwerk/.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import demo from '../../data/examples/night-shift/rack.json' with { type: 'json' };
import { studio } from './app.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

scenario(
  'browser mode',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const first = await newProfile(),
      app = studio(first.page);

    await first.page.goto(site.url);
    await app.seeIn3D();
    await app.changeTo2D();
    assert.deepEqual(await app.modulesShown(), demo.instances.map(({ id }) => id).sort());

    const { from, to } = await app.moveElsewhere('pam');
    assert.notDeepEqual(to, from);
    await app.undo();
    await app.standsAt('pam', from);
    await app.redo();
    await app.standsAt('pam', to);

    await first.quiet();
    await first.page.reload();
    await app.standsAt('pam', to);

    await app.addModule('Steppy');
    const rack = await app.rack();
    assert.equal(rack.modules.length, demo.instances.length + 1);

    // The visitor looks in 2D at once: 3D has been seen, and building it again would double the run.
    const link = await app.copyLink(),
      second = await newProfile({ view: '2D' }),
      visitor = studio(second.page);
    await second.page.goto(link);
    await visitor.seeLinkedRack();
    assert.deepEqual(await visitor.rack(), rack);

    // Gear stands beside the rack, in the same order of Undo, and is still there after a reload.
    await app.putOnDesk('Octatrack MKII');
    await app.undo();
    await app.gearOnDesk().waitFor({ state: 'detached' });
    await app.redo();
    await app.gearOnDesk().waitFor();
    await first.quiet();
    await first.page.reload();
    await app.gearOnDesk().waitFor();
  },
);
