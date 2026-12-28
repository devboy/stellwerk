import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PlanningWorkspace } from '../../generated/contracts.ts';
import type { Workbench } from '../../workbench/api.ts';
import { RACK_ID } from '../model/workspace.ts';
import { plannerContext } from './context.ts';
import { patchActions } from './patchActions.ts';
import { rackActions } from './rackActions.ts';
import { useShownVersion, type ShownVersion } from './useShownVersion.ts';

test('with no rack in view, nothing the planner does writes to the live rack', async () => {
  const written: string[] = [];
  const spy = (name: string) => async () => (written.push(name), true);
  const latest = {
    current: {
      rack: null,
      canChange: true,
      show: () => {},
      notify: () => {},
      changeCables: spy('changeCables'),
      changeTogether: spy('changeTogether'),
      openDocument: spy('openDocument'),
    } as unknown as Workbench,
  };
  const workspace = {
    versions: [{ id: RACK_ID, name: 'Live rack', createdAt: '' }],
    patches: [{ id: 'p', name: 'Dub', patch: { connections: [], paths: [] }, modules: [] }],
  } as unknown as PlanningWorkspace;
  const store = new Proxy({}, { get: (_, name) => spy(String(name)) });

  // The waiting for a rack is the real one: a live rack and no rack both go without a document of their own.
  let shown!: ShownVersion;
  renderToStaticMarkup(
    createElement(() => {
      shown = useShownVersion(latest, null);
      return null;
    }),
  );
  const context = plannerContext({ ...shown, latest, store: store as never, workspace, openId: null });
  const racks = rackActions(context, () => {}),
    patches = patchActions(context, null, { found: null, note: () => {}, forget: () => {} });

  await patches.savePatch('Night');
  await patches.updatePatch('p');
  await patches.plugPatch('p');
  await patches.clearCables();
  await racks.setLocked(true);
  await racks.saveRackFile();
  assert.equal(await racks.newRack('Next', {} as never), null);
  assert.equal(await racks.importRack('Next', {} as never, '', {}), null);
  assert.deepEqual(written, []);
});
