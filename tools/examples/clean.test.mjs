import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanDesk, cleanRack, lacking, rackIds, withCables } from './clean.mjs';

const library = new Map(
  [
    {
      id: 'maker/voice',
      defaultVariant: 'grey',
      variants: [{ id: 'grey' }, { id: 'black' }],
      ports: [
        { id: 'out', signal: 'audio' },
        { id: 'midiOut', signal: 'MIDI' },
      ],
      controls: [{ id: 'level' }],
    },
    { id: 'maker/mult', ports: [{ id: 'in' }, { id: 'midiIn' }], controls: [] },
  ].map(module => [module.id, module]),
);
const gear = new Map([['maker/sampler', new Set(['inL'])]]);

const cable = (id, from, to, more) => ({
  id,
  from: { instanceId: from[0], portId: from[1] },
  to: { instanceId: to[0], portId: to[1] },
  ...more,
});
const project = () => ({
  version: 1,
  name: 'What it was called once',
  definitions: [{ id: 'mine/mult' }],
  instances: [
    {
      id: 'x2',
      definitionId: 'maker/voice',
      status: 'owned',
      values: { level: 0.5 },
      rotationDeg: 180,
      note: 'ask Kim',
    },
    {
      id: 'x1',
      definitionId: 'maker/voice',
      variant: 'black',
      status: 'source-only',
      values: {},
      settings: { sold: 1 },
    },
    { id: 'x3', definitionId: 'mine/mult', status: 'owned', values: {} },
    { id: 'spare', definitionId: 'maker/voice', status: 'source-only', values: {} },
  ],
  case: {
    name: 'The case in the kitchen',
    banks: [{ id: 'b' }],
    rows: [{ id: 'top' }, { id: 'low' }],
    placements: [
      { instanceId: 'x3', rowId: 'low', xHp: 0 },
      { instanceId: 'x2', rowId: 'top', xHp: 20 },
      { instanceId: 'x1', rowId: 'top', xHp: 0 },
    ],
    sourceNotes: ['bought from Kim'],
    geometryConfidence: 'as Kim says',
    otherLimits: { b: {} },
  },
  patch: {
    connections: [
      cable('c1', ['x1', 'out'], ['x3', 'in'], { color: '#fff', annotation: 'too loud' }),
      cable('c2', ['x2', 'midiOut'], ['x3', 'midiIn'], { color: '#000' }),
      cable('c3', ['spare', 'out'], ['x3', 'in']),
    ],
    paths: [
      { id: 'p', label: 'Voice A', annotation: 'for Friday', color: '#fff', connectionIds: ['c1', 'c3'] },
      { id: 'q', label: 'Old', annotation: '', connectionIds: ['c3'] },
    ],
  },
});
const clean = (more = {}) =>
  cleanRack(project(), {
    short: 'left',
    name: 'Left',
    library,
    instead: new Map([['mine/mult', 'maker/mult']]),
    ...more,
  });

test('a rack is named after what it is, and what is only its owner’s stays behind', () => {
  const { rack } = clean();
  assert.deepEqual(rack.instances, [
    { id: 'left-voice-1', definitionId: 'maker/voice', variant: 'black', status: 'owned', values: {} },
    {
      id: 'left-voice-2',
      definitionId: 'maker/voice',
      variant: 'grey',
      status: 'owned',
      values: { level: 0.5 },
      rotationDeg: 180,
    },
    { id: 'left-mult', definitionId: 'maker/mult', status: 'owned', values: {} },
  ]);
  assert.equal(rack.name, 'Left');
  assert.deepEqual(
    rack.patch.connections.map(({ id, from, to }) => [id, from.instanceId, to.instanceId]),
    [
      ['left-cable-1', 'left-voice-1', 'left-mult'],
      ['left-cable-2', 'left-voice-2', 'left-mult'],
    ],
  );
  const text = JSON.stringify(rack);
  for (const own of ['Kim', 'loud', 'Friday', 'Old', 'once', 'sold', 'spare', 'otherLimits', 'mine/', 'x1'])
    assert.equal(text.includes(own), false, own);
});

test('a cable without a tag is tagged by what it carries', () => {
  assert.deepEqual(
    clean().rack.patch.paths.map(({ label, connectionIds }) => [label, connectionIds]),
    [
      ['Voice A', ['left-cable-1']],
      ['MIDI', ['left-cable-2']],
    ],
  );
});

test('the case keeps the words the example has for it, as long as it is the same case', () => {
  const words = { name: 'A case', geometryConfidence: 'Drawn by eye.' };
  const { banks, rows } = project().case;
  const described = clean({ known: { case: { ...words, banks, rows } } }).rack.case;
  assert.deepEqual([described.name, described.geometryConfidence], ['A case', 'Drawn by eye.']);
  const other = clean({ known: { case: { ...words, banks, rows: [] } } }).rack.case;
  assert.equal(other.geometryConfidence, 'unmeasured');
});

test('two racks of a desk share no id, and the cables of the desk follow what they were plugged into', () => {
  const [first, second] = rackIds(['left', 'right']);
  const racks = [
    { own: 'one', id: first, ...clean() },
    { own: 'two', id: second, ...clean({ short: 'right' }) },
  ];
  const place = { x: 0, z: 0 };
  const desk = cleanDesk(
    {
      format: 1,
      id: 'd',
      things: [
        { id: 'a', rack: 'one', place },
        { id: 'b', rack: 'two', place },
        { id: 'c', gear: 'maker/sampler', place, note: 'Kim’s' },
      ],
      cables: [
        {
          id: 'z',
          from: { thing: 'b', instance: 'x2', port: 'out' },
          to: { thing: 'c', port: 'inL', was: 'Sampler, In L' },
          annotation: 'ask Kim',
        },
      ],
    },
    new Map(racks.map(rack => [rack.own, rack])),
  );
  assert.deepEqual(
    desk.things.map(({ id, rack }) => [id, rack]),
    [
      ['rack', 'rack'],
      ['right', 'right'],
      ['sampler', undefined],
    ],
  );
  assert.deepEqual(desk.cables, [
    {
      id: 'desk-cable-1',
      from: { thing: 'right', instance: 'right-voice-2', port: 'out' },
      to: { thing: 'sampler', port: 'inL', was: 'Sampler, In L' },
    },
  ]);
  const ids = racks.flatMap(({ rack }) =>
    [rack.instances, rack.patch.connections, rack.patch.paths].flatMap(items => items.map(({ id }) => id)),
  );
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(lacking({ racks, desk }, library, gear), []);
});

test('the tags of the desk’s cables come along, and what is noted on them only when asked for', () => {
  const place = { x: 0, z: 0 };
  const own = {
    format: 3,
    id: 'mine',
    things: [{ id: 'c', gear: 'maker/sampler', place }],
    cables: [
      {
        id: 'z',
        from: { thing: 'c', port: 'inL' },
        to: { thing: 'speakers', port: 'left' },
        annotation: 'Mix',
        tags: ['t1'],
      },
    ],
    tags: [
      { id: 't1', label: 'Left side', annotation: 'ask Kim', color: '#fff' },
      { id: 't2', label: 'On nothing', annotation: '', color: '#000' },
    ],
  };
  const desk = cleanDesk(own, new Map());
  assert.deepEqual(desk.tags, [{ id: 'desk-tag-left-side', label: 'Left side', annotation: '', color: '#fff' }]);
  assert.deepEqual([desk.cables[0].tags, desk.cables[0].annotation], [['desk-tag-left-side'], undefined]);
  const noted = cleanDesk(own, new Map(), { notes: true });
  assert.deepEqual([noted.cables[0].annotation, noted.tags[0].annotation], ['Mix', 'ask Kim']);
});

test('one more cable ends in modules of the case, and in no others', () => {
  const [last] = withCables(project(), ['x1.midiOut,x3.midiIn,#eee']).patch.connections.slice(-1);
  assert.deepEqual(last, {
    id: 'added-1',
    from: { instanceId: 'x1', portId: 'midiOut' },
    to: { instanceId: 'x3', portId: 'midiIn' },
    color: '#eee',
  });
  assert.throws(() => withCables(project(), ['x1.out,spare.in,#eee']), /spare/);
});

test('what is not shipped is named, and each thing once', () => {
  const { rack } = clean({ instead: new Map() });
  rack.instances[0].variant = 'red';
  rack.instances[1].values.gone = 1;
  rack.patch.connections[0].from.portId = 'sub';
  const place = { x: 0, z: 0 };
  const desk = {
    things: [
      { id: 'rack', rack: 'rack', place },
      { id: 's', gear: 'maker/sampler', place },
      { id: 'n', gear: 'maker/new', place },
    ],
    cables: [{ from: { thing: 'rack', instance: undefined, port: 'out' }, to: { thing: 's', port: 'aux' } }],
  };
  assert.deepEqual(lacking({ racks: [{ id: 'rack', rack }], desk }, library, gear), [
    'maker/voice in red',
    'maker/voice has no control gone',
    'the module mine/mult',
    'maker/voice has no jack sub',
    'the device maker/new',
    'a cable goes to a module that is not in its case: undefined, out',
    'maker/sampler has no jack aux',
  ]);
});
