import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { learnRackNames, rackNameOf } from './rackNames.ts';
import { createSession, type Racks } from './session.ts';

const project = { definitions: [], instances: [], case: {}, patch: {} } as unknown as Project;
const racks: Racks = {
  loadRack: async () => ({ project, warnings: [], revision: '1' }),
  saveRack: () => Promise.reject(new TypeError('offline')),
  importModules: () => Promise.reject(new TypeError('offline')),
  restatePassport: async () => {},
};
const histories = { read: async () => null, keep: async () => {} };

test('a rename in the list is what everybody says from then on', async () => {
  const session = createSession('b', racks, histories);
  await session.load();
  assert.equal(session.name(), 'your rack');
  learnRackNames([
    { id: 'rack', name: 'Synths' },
    { id: 'b', name: 'Drums' },
  ]);
  assert.equal(session.name(), 'Drums');
  learnRackNames([{ id: 'b', name: 'Percussion' }]);
  assert.deepEqual([session.name(), rackNameOf('b'), rackNameOf('rack')], ['Percussion', 'Percussion', 'Synths']);
  assert.equal(JSON.stringify(session.state()).includes('Percussion'), false, 'the session keeps no copy of it');
});
