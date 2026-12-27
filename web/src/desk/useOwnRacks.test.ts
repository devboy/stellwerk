import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement } from 'react';
import { setBackend, type AppBackend } from '../backend/index.ts';
import type { PlanningWorkspace } from '../generated/contracts.ts';
import { useOwnRacks } from './useOwnRacks.ts';

// As much of a browser as React needs to draw components that put nothing on the screen.
const nothing = () => {};
const page = { nodeType: 9, addEventListener: nothing };
const container = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: page, addEventListener: nothing };
Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  window: { addEventListener: nothing, removeEventListener: nothing, HTMLIFrameElement: class {} },
  BroadcastChannel: class {
    postMessage = nothing;
  },
});

test('the desk reads the list only when it wants to, and draws anew only when it has changed', async () => {
  let reads = 0,
    revision = '1';
  const versions = [
    { id: 'rack', name: 'Synths' },
    { id: 'gone', name: 'Old', deletedAt: 'yesterday' },
  ];
  const planning = async () => {
    reads++;
    return { workspace: structuredClone({ versions, patches: [] }) as unknown as PlanningWorkspace, revision };
  };
  setBackend({ loadPlanning: planning, savePlanning: planning } as unknown as AppBackend);
  const drawn: ReturnType<typeof useOwnRacks>[] = [];
  const Desk = ({ wanted }: { wanted: boolean }) => {
    drawn.push(useOwnRacks(wanted));
    return null;
  };
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(container as unknown as Element);
  const draw = (wanted: boolean) => act(async () => root.render(createElement(Desk, { wanted })));

  await draw(false);
  await draw(false);
  assert.equal(reads, 0);
  assert.equal(drawn[0], drawn.at(-1));
  assert.deepEqual(drawn[0]!.racks, []);

  await draw(true);
  const read = drawn.at(-1)!;
  assert.deepEqual(read.racks, [{ id: 'rack', name: 'Synths' }]);
  assert.deepEqual([...read.deleted], ['gone']);

  // Coming back to an unchanged list: a save in this window makes it read again.
  const times = drawn.length;
  const { backend } = await import('../backend/index.ts');
  await act(async () => void (await backend().savePlanning({ workspace: { versions } as never, revision })));
  assert.ok(reads > 2);
  assert.equal(drawn.length, times);

  revision = '2';
  versions[0]!.name = 'Drums';
  await act(async () => void (await backend().savePlanning({ workspace: { versions } as never, revision })));
  assert.deepEqual(drawn.at(-1)!.racks, [{ id: 'rack', name: 'Drums' }]);
  await act(async () => root.unmount());
});
