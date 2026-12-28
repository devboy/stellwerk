import assert from 'node:assert/strict';
import test from 'node:test';
import type { Notice, Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';
import { startDesk } from './startRack.ts';

test('a new desk says where the named desk before it is, by the name of the desk', async () => {
  const said: string[] = [];
  // As it is while the new desk is being chosen: the bare table is shown, and the workbench names no desk.
  const workbench = {
    desk: { name: 'Studio Table' },
    namedDesk: null,
    deskName: null,
    bare: true,
    rackForDesk: false,
    openDesk: async () => true,
    camera: () => {},
    notify: ({ text }: Notice) => said.push(text),
  } as unknown as Workbench;
  await startDesk(workbench, () => ({ open: { id: 'rack', name: 'Doepfer 12U 84 HP' } }) as unknown as Planner);
  assert.deepEqual(said, ['Studio Table is under Desks and racks']);
});
