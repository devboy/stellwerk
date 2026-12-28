import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement } from 'react';
import { setBackend, type AppBackend } from '../../backend/index.ts';
import type { Project } from '../../generated/contracts.ts';
import { useRackSizes, type RackSizes } from './useRackSizes.ts';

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

const rackOf = (modules: number) =>
  ({ case: { placements: Array(modules).fill({}) }, patch: { connections: [] } }) as unknown as Project;

test('a list that comes after the sheet was opened still brings the sizes, and they stay', async t => {
  // What the holder keeps for a while after the last reader is let go of by hand.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  setBackend({
    loadRack: async () => ({ project: rackOf(21), revision: '1' }),
  } as unknown as AppBackend);
  let sizes: RackSizes | undefined;
  const Sheet = ({ listed }: { listed: readonly string[] }) => {
    sizes = useRackSizes({ id: 'rack', project: rackOf(0) }, listed);
    return null;
  };
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(container as unknown as Element);
  const draw = (listed: readonly string[]) => act(async () => root.render(createElement(Sheet, { listed })));

  await draw([]);
  assert.equal(sizes!.of('b'), undefined);
  await draw(['b']);
  assert.deepEqual(sizes!.of('b'), { modules: 21, cables: 0 });
  await draw([]);
  t.mock.timers.runAll();
  await draw([]);
  assert.deepEqual(sizes!.of('b'), { modules: 21, cables: 0 });
  await act(async () => root.unmount());
  t.mock.timers.runAll();
});
