import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, Gear, Project } from '../generated/contracts.ts';
import type { Visit } from '../model/marks.ts';
import { visitBar } from './visitBar.ts';

const rack = (name: string) => ({ name }) as Project,
  place = { x: 0, z: 0 };
const desk: Desk = {
  format: 1,
  id: 'theirs',
  things: [
    { id: 'left', rack: 'rack', place },
    { id: 'right', rack: 'drums', place },
    { id: 'box', gear: 'maker/sampler', place },
    { id: 'other', gear: 'maker/unknown', place },
  ],
  cables: [],
};
const visit: Visit = {
  table: { desk, racks: { rack: rack('Synths'), drums: rack('Drums') } },
  rack: 'rack',
  keep() {},
};
const gear = new Map([['maker/sampler', { id: 'maker/sampler', model: 'Sampler' } as Gear]]);

test('the bar names what stands on the desk that is looked at, and goes there', () => {
  const did: string[] = [];
  const bar = visitBar(visit, gear, {
    take: id => did.push(`take ${id}`),
    camera: ({ thing }) => did.push(`see ${thing}`),
    keepFirst: () => did.push('keep first'),
  });
  assert.deepEqual(
    bar.racks.map(({ name, atHand }) => [name, atHand]),
    [
      ['Synths', true],
      ['Drums', false],
    ],
  );
  assert.deepEqual(
    bar.gear.map(({ name }) => name),
    ['Sampler'],
  );
  for (const { go } of [...bar.racks, ...bar.gear]) go();
  bar.add();
  assert.deepEqual(did, ['see left', 'take drums', 'see right', 'see box', 'keep first']);
});
