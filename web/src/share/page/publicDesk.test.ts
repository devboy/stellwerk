import assert from 'node:assert/strict';
import test from 'node:test';
import { publicDesk } from './publicDesk.ts';

test('a page lists each device once with how often it stands there, and no thing by its id', () => {
  const device = { maker: 'Elektron', model: 'Octatrack MKII' },
    thing = (id: string, own?: typeof device) => ({ id, name: 'secret', atHand: !own, points: [], device: own });
  const said = publicDesk({
    things: [thing('secret-rack'), thing('secret-1', device), thing('secret-2', device)],
    cables: [
      {
        id: 'secret-c',
        from: 'secret-1',
        to: 'secret-2',
        color: 'url(x)',
        names: ['A, Out', 'B, In'],
        joint: '–',
        tags: ['Gate'],
      },
    ],
    chosen: null,
  });
  assert.deepEqual(said, {
    gear: [{ ...device, count: 2 }],
    cables: [{ from: 'A, Out', to: 'B, In', joint: '–', color: '#e3a85c', tags: ['Gate'] }],
  });
  assert.ok(!JSON.stringify(said).includes('secret'));
});
