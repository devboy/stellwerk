// The built program with its own page, started on an empty data folder: `make build`.
import assert from 'node:assert/strict';
import { studio } from './app.ts';
import { startServer } from './builtServer.ts';
import { scenario } from './scenario.ts';

scenario('server mode', startServer, async (server, newProfile) => {
  // In 2D: 3D is the same page in both modes and is looked at in the other one.
  const profile = await newProfile({ view: '2D' }),
    app = studio(profile.page);

  await profile.page.goto(server.url);
  await app.see2D();
  const { from, to } = await app.moveElsewhere('grit');
  assert.notDeepEqual(to, from);

  await app.seeAllLoaded();
  await profile.quiet();
  await profile.page.reload();
  await app.standsAt('grit', to);
  const { instanceId, ...written } = (await server.project()).case.placements.find(
    ({ instanceId }) => instanceId === 'grit',
  )!;
  assert.deepEqual(written, to);
});
