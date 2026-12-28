// A step that a rule keeps from being undone is said once and goes, and the next Undo goes further back.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

const WHY = 'Two modules would lie on each other.';

scenario('pointer: a step that can never be undone holds nothing up', startServer, async (server, newProfile) => {
  const { page, problems } = await newProfile({ view: '2D' }),
    app = studio(page);
  await page.goto(server.url);
  await app.see2D();
  // The desk comes a moment after the rack, with cables of its own.
  await app.gearOnDesk().first().waitFor();
  const own = await app.rack();
  await app.addModule('Steppy');
  await app.saved(/^Added Steppy at Flat, HP 83/);
  await app.addModule('Steppy');
  // Not before it is saved: the answer given below is meant for the step back alone.
  await app.saved(/^Added Steppy at Flat, HP 91/);
  const both = await app.rack();

  // The rules of the server cannot be broken from here, so its answer is given in its place.
  await page.route(
    ({ pathname }) => pathname === '/api/project',
    route =>
      route.request().method() === 'PUT'
        ? route.fulfill({ status: 422, json: { kind: 'invalid', error: WHY, reasons: [WHY] } })
        : route.fallback(),
  );
  await page.keyboard.press('ControlOrMeta+z');
  await app.saved(new RegExp(`^That step cannot be undone any more, so it was dropped: ${WHY}`));
  assert.deepEqual(await app.rack(), both);
  assert.ok(problems.length && problems.every(problem => problem.includes('422')), problems.join('\n'));
  problems.length = 0;

  await page.unrouteAll();
  await app.undo();
  // It leads to how the rack was before the first of the two.
  assert.deepEqual(await app.rack(), own);
});
