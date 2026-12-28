import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { describeChange } from './changeSummary.ts';
import {
  addCable,
  addOffRackInstance,
  annotateCable,
  noteModule,
  parkModules,
  recolorCables,
  removeCables,
  removeModule,
  repatchCable,
  rotateModule,
  unusualCable,
} from './commands.ts';
import { restack } from './stacks.ts';
import { addTag, assignTag, changeTag, removeTag, tagCables } from './tags.ts';

const port = (id: string, direction: string, signal = 'CV') => ({
  id,
  label: id.toUpperCase(),
  direction,
  signal,
  xMm: 5,
  yMm: 20,
});
const base = {
  definitions: [
    {
      id: 'blast',
      model: 'Ballista Blast',
      hp: 12,
      ports: [port('out', 'out'), port('out2', 'out'), port('in', 'in')],
      controls: [{ id: 'pitch', label: 'PITCH' }],
    },
    { id: 'slew', model: 'A-171-4', hp: 8, ports: [port('cv', 'in'), port('audio', 'in', 'audio')], controls: [] },
  ],
  instances: [
    { id: 'a', definitionId: 'blast', status: 'owned', values: {} },
    { id: 'b', definitionId: 'slew', status: 'owned', values: {} },
  ],
  case: {
    rows: [
      { id: 'r1', label: 'Top 1' },
      { id: 'r4', label: 'Bottom 1' },
    ],
    banks: [],
    placements: [
      { instanceId: 'a', rowId: 'r1', xHp: 0 },
      { instanceId: 'b', rowId: 'r1', xHp: 12 },
    ],
  },
  patch: { connections: [], paths: [] },
} as unknown as Project;
const place = (placements: [string, string, number][]) => ({
  ...base,
  case: { ...base.case, placements: placements.map(([instanceId, rowId, xHp]) => ({ instanceId, rowId, xHp })) },
});
const from = (portId: string) => ({ instanceId: 'a', portId }),
  to = (portId: string) => ({ instanceId: 'b', portId });

test('names moved, shifted, parked, added and rotated modules', () => {
  assert.equal(
    describeChange(
      base,
      place([
        ['a', 'r4', 73],
        ['b', 'r1', 12],
      ]),
    ),
    'Moved Ballista Blast to Bottom 1, HP 73',
  );
  assert.equal(
    describeChange(
      base,
      place([
        ['a', 'r1', 8],
        ['b', 'r1', 0],
      ]),
      new Set(['b']),
    ),
    'Moved A-171-4 to Top 1, HP 0 · shifted 1 neighbor',
  );
  assert.equal(
    describeChange(
      base,
      place([
        ['a', 'r4', 0],
        ['b', 'r4', 12],
      ]),
      new Set(['a', 'b']),
    ),
    'Moved 2 modules',
  );
  assert.equal(describeChange(base, place([['a', 'r1', 0]])), 'Moved A-171-4 to the desk');
  assert.equal(describeChange(base, addOffRackInstance(base, 'slew', 'c')), 'Added A-171-4 to the desk');
  assert.equal(describeChange(base, rotateModule(base, 'a')), 'Rotated Ballista Blast');
});

test('names cables by their jacks and points out unusual ones', () => {
  const cabled = addCable(base, from('out'), to('cv'));
  assert.equal(describeChange(base, cabled), 'Added cable Ballista Blast OUT to A-171-4 CV');
  assert.equal(describeChange(cabled, base), 'Removed cable Ballista Blast OUT to A-171-4 CV');
  assert.equal(
    describeChange(cabled, removeCables(cabled, [cabled.patch.connections[0]!.id])),
    'Removed cable Ballista Blast OUT to A-171-4 CV',
  );
  assert.match(
    describeChange(cabled, repatchCable(cabled, cabled.patch.connections[0]!.id, 'to', to('audio')))!,
    /^Moved cable, now Ballista Blast OUT to A-171-4 AUDIO · check levels: CV → audio$/,
  );
  assert.match(describeChange(base, addCable(base, from('out'), from('out2')))!, / · two outputs are joined here$/);
  assert.match(describeChange(base, addCable(base, from('in'), to('cv')))!, / · unusual: both jacks are inputs$/);
});

test('names settings, and stays quiet about anything outside rack and patch', () => {
  const instances = (change: object) => ({
    ...base,
    instances: base.instances.map(item => (item.id === 'a' ? { ...item, ...change } : item)),
  });
  assert.equal(describeChange(base, instances({ values: { pitch: 4 } })), 'Set Ballista Blast PITCH to 4');
  assert.equal(describeChange(base, instances({ locked: true })), 'Locked Ballista Blast');
  assert.equal(describeChange(base, noteModule(base, 'a', 'loud')), 'Changed the note on Ballista Blast');
  assert.equal(describeChange(base, { ...base, name: 'Other' } as typeof base), null);
  assert.equal(describeChange(base, base), null);
});

test('names changes to tags, cable details and stacks', () => {
  const cabled = addCable(addCable(base, from('out'), to('cv')), from('out'), to('audio')),
    [first, second] = cabled.patch.connections.map(({ id }) => id) as [string, string];
  const tag = addTag(cabled, { id: 's', label: 'Audio', annotation: '', color: '#ffffff', connectionIds: [] });
  assert.equal(describeChange(cabled, tag), 'Added tag Audio');
  assert.equal(describeChange(tag, removeTag(tag, 's')), 'Removed tag Audio');
  assert.equal(describeChange(tag, changeTag(tag, 's', { label: 'Voice' })), 'Renamed tag Audio to Voice');
  const member = assignTag(tag, 's', [first], true);
  assert.equal(describeChange(tag, member), 'Tagged 1 cable Audio');
  assert.equal(describeChange(member, assignTag(member, 's', [first], false)), 'Took Audio off 1 cable');
  assert.equal(describeChange(tag, tagCables(tag, [first, second], ['audio', 'gate'])), 'Tagged 2 cables Audio, gate');
  assert.equal(describeChange(member, removeCables(member, [first])), 'Removed cable Ballista Blast OUT to A-171-4 CV');
  assert.equal(
    describeChange(cabled, recolorCables(cabled, [first], '#000000')),
    'Changed the colour of cable Ballista Blast OUT to A-171-4 CV',
  );
  assert.equal(
    describeChange(cabled, annotateCable(cabled, first, 'slow')),
    'Changed the note on cable Ballista Blast OUT to A-171-4 CV',
  );
  assert.equal(
    describeChange(cabled, restack(cabled, from('out'), [second, first])),
    'Changed the order of stacked cables',
  );
  assert.equal(describeChange(cabled, removeCables(cabled, [first, second])), 'Removed 2 cables');
  assert.equal(
    describeChange(cabled, recolorCables(cabled, [first, second], '#000000')),
    'Changed the colour of 2 cables',
  );
  const parked = parkModules(cabled, ['b']);
  assert.equal(describeChange(parked, removeModule(parked, 'b')), 'Removed A-171-4 and its 2 cables');
  // Straight out of the rack is the same, in one change.
  assert.equal(describeChange(cabled, removeModule(cabled, 'b')), 'Removed A-171-4 and its 2 cables');
});

test('a jack that offers or takes the kind is nothing to check', () => {
  const warned = (sent: string, taken: string) =>
    unusualCable(
      {
        ...base,
        definitions: [
          { ...base.definitions[0]!, ports: [port('out', 'out', sent)] },
          { ...base.definitions[1]!, ports: [port('cv', 'in', taken)] },
        ],
      } as Project,
      { from: from('out'), to: to('cv') },
    );
  for (const [sent, taken] of [
    ['audio/CV', 'CV'],
    ['pitch CV', 'CV'],
    ['trigger', 'gate / CV'],
    ['gate', 'clock'],
  ])
    assert.equal(warned(sent!, taken!), null, `${sent} → ${taken}`);
  assert.equal(warned('CV', 'audio'), 'check levels: CV → audio');
});
