import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Definition, Port, Project } from '../../generated/contracts.ts';
import { arrangeSignals } from './arrangement.ts';
import { frameFrom, placeIn, vantage } from '../motion/vantage.ts';
import { followStream } from './followStream.ts';
import { readSignals } from './signalGraph.ts';
import { routeStream } from './streamRoute.ts';
import { deskPatch, type WiredDesk } from '../../model/desk/wiring.ts';
import { NOTHING_PATCHED } from '../../model/patched.ts';

const port = (id: string, direction: Port['direction'], signal?: string, label = id): Port => ({
  id,
  label,
  xMm: 5,
  yMm: 5,
  direction,
  signal,
});
const PORTS = [
  port('out', 'out', 'CV'),
  port('in', 'in', 'CV'),
  port('gate', 'out', 'gate'),
  port('audio', 'out', 'audio'),
  port('m1', 'both'),
  port('m2', 'both'),
  { ...port('pin', 'both'), socket: 'pin' as const },
  { ...port('pin2', 'both'), socket: 'pin' as const },
];
/** Cables as "a.out>b.in". */
function patch(...cables: string[]): Project {
  const ends = cables.map(cable =>
    cable.split('>').map(end => {
      const [instanceId, portId] = end.split('.');
      return { instanceId: instanceId!, portId: portId! };
    }),
  );
  const ids = [...new Set(ends.flat().map(({ instanceId }) => instanceId))],
    definition: Definition = {
      id: 'd',
      manufacturer: '',
      model: '',
      variant: '',
      hp: 10,
      panelHeightMm: 128,
      ports: PORTS,
      controls: [],
      sources: [],
    };
  return {
    version: 1,
    name: '',
    definitions: [definition],
    instances: ids.map(id => ({ id, definitionId: 'd', status: 'owned', values: {} })),
    case: { name: '', banks: [], rows: [], placements: [], sourceNotes: [], geometryConfidence: '' },
    patch: { connections: ends.map(([from, to], index) => ({ id: `c${index}`, from: from!, to: to! })), paths: [] },
  };
}
const arrange = (project: Project) => arrangeSignals(readSignals(project), () => ({ width: 50, height: 128 }));

test('signals run from outputs to inputs, however the cable was saved', () => {
  const { streams } = readSignals(patch('b.in>a.out', 'a.m1>b.m1', 'a.gate>b.m1'));
  assert.deepEqual(
    streams.map(({ source, reversed, certain }) => [source.instanceId, reversed, certain]),
    [
      ['a', true, true],
      ['a', false, false],
      ['a', false, true],
    ],
  );
});

test('all cables on one multiple carry the kind that says most', () => {
  const { streams } = readSignals(patch('a.gate>b.m1', 'b.m1>c.in', 'b.m1>d.m2'));
  assert.deepEqual(
    streams.map(({ kind }) => kind),
    ['gate', 'gate', 'gate'],
  );
});

/** The kinds of one cable from each output signal to each input signal, or to and from a multiple where there is none. */
function kinds(...cables: readonly (readonly [sent: string | undefined, taken: string | undefined])[]) {
  return cables.map(([sent, taken]) => {
    const project = patch('a.from>b.to');
    project.definitions[0]!.ports = [port('from', 'out', sent), port('to', 'in', taken)];
    return readSignals(project).streams[0]!.kind;
  });
}

test('a cable carries what both of its jacks can agree on', () => {
  assert.deepEqual(
    kinds(
      ['audio/CV', 'audio'],
      ['audio/CV', 'CV'],
      ['audio', 'CV'],
      ['CV', 'gate'],
      ['gate', 'clock'],
      ['noise', undefined],
    ),
    ['audio', 'control', 'audio', 'gate', 'clock', 'audio'],
  );
  assert.deepEqual(
    kinds(['trigger', 'gate/trigger'], ['gate', 'trigger/gate'], ['gate/trigger', 'gate'], ['trigger', 'gate']),
    ['trigger', 'gate', 'gate', 'trigger'],
  );
  // A jack that takes anything says nothing about what it gets.
  assert.deepEqual(
    kinds(['pitch CV', 'gate / CV / clock'], ['audio', 'audio / gate / CV / clock'], [undefined, undefined]),
    ['control', 'audio', 'unknown'],
  );
});

test('the direction of a cable decides, not the order it was saved in', () => {
  const project = patch('b.in>a.audio');
  assert.equal(readSignals(project).streams[0]!.kind, 'audio');
});

test('a multiple copies what is fed into it', () => {
  const project = patch('a.out>b.m1', 'b.m1>c.gate-in', 'b.m1>d.in');
  project.definitions[0]!.ports = [...PORTS, port('gate-in', 'in', 'gate')];
  assert.deepEqual(
    readSignals(project).streams.map(({ kind }) => kind),
    ['control', 'control', 'control'],
  );
});

test('every module stands right of what feeds it, and none covers another', () => {
  const project = patch(
      'a.out>b.in',
      'b.out>c.in',
      'a.gate>c.in',
      'c.audio>d.in',
      'b.gate>e.in',
      'e.out>d.in',
      'x.out>y.in',
    ),
    { standings } = arrange(project);
  for (const { from, to } of project.patch.connections)
    assert.ok(
      standings.get(from.instanceId)!.x < standings.get(to.instanceId)!.x,
      `${from.instanceId} is not left of ${to.instanceId}`,
    );
  const all = [...standings.values()];
  for (const [index, a] of all.entries())
    for (const b of all.slice(index + 1))
      assert.ok(Math.abs(a.x - b.x) >= 50 || Math.abs(a.y - b.y) >= 128, 'two modules cover each other');
});

test('a loop is cut at one cable and leaves everything else in order', () => {
  const { standings, returning } = arrange(patch('a.out>b.in', 'b.out>c.in', 'c.out>b.in', 'c.gate>c.in'));
  assert.deepEqual([...returning], ['c2']);
  assert.ok(standings.get('a')!.x < standings.get('b')!.x && standings.get('b')!.x < standings.get('c')!.x);
});

test('nothing but loops still gives an arrangement', () => {
  assert.equal(arrange(patch('a.out>b.in', 'b.out>a.in')).standings.size, 2);
  assert.equal(arrange(patch('a.out>a.in')).standings.size, 1);
});

test('following leads through the patch and stays at its end', () => {
  const graph = readSignals(patch('b.out>c.in', 'a.out>b.in', 'b.gate>d.in'));
  const first = followStream(graph, null, 'onwards', null);
  assert.equal(first, 'c1');
  assert.equal(followStream(graph, 'c1', 'onwards', null), 'c0');
  assert.equal(followStream(graph, 'c0', 'next beside', null), 'c2');
  assert.equal(followStream(graph, 'c0', 'onwards', null), 'c2');
  assert.equal(followStream(graph, 'c0', 'back', null), 'c1');
  assert.equal(followStream(graph, 'c0', 'back', new Set(['c0'])), 'c0');
});

test('what one module feeds is seen to the right of it, although it stands nearer', () => {
  const targets = ['b', 'c', 'd', 'e', 'f', 'g'],
    { standings } = arrange(patch(...targets.map(id => `a.out>${id}.in`))),
    view = vantage(0.34, 0.07),
    size = { width: 50, height: 128 };
  const at = (id: string, x = 0, y = 0) => {
    const standing = standings.get(id)!;
    return placeIn(view, standing.x + x * size.width, standing.y + y * size.height, standing.z);
  };
  const corners = [...standings.keys()].flatMap(id => [-0.5, 0.5].flatMap(x => [-0.5, 0.5].map(y => at(id, x, y)))),
    { target, distance } = frameFrom(view, corners, 16 / 9, { left: 0.05, right: 0.05, top: 0.09, bottom: 0.2 });
  const seen = (id: string) => {
    const from = at(id).sub(target);
    return from.dot(view.right) / (distance - from.dot(view.toward));
  };
  for (const id of targets)
    assert.ok(seen(id) > seen('a') + 0.05, `${id} is seen at ${seen(id)}, its source at ${seen('a')}`);
});

test('following onwards reaches every cable, also in separate patches and circles', () => {
  const graph = readSignals(patch('a.out>b.in', 'a.gate>c.in', 'b.out>d.in', 'x.out>y.in', 'p.out>q.in', 'q.out>p.in')),
    reached: string[] = [];
  for (
    let at = followStream(graph, null, 'onwards', null)!;
    !reached.includes(at);
    at = followStream(graph, at, 'onwards', null)!
  )
    reached.push(at);
  assert.deepEqual(reached, ['c0', 'c2', 'c1', 'c3', 'c4', 'c5']);
});

test('cables go around modules they are not plugged into', () => {
  const box = (id: string, x: number, y: number) => ({ id, left: x - 25, right: x + 25, bottom: y - 64, top: y + 64 }),
    modules = [box('a', 0, 0), box('between', 100, 0), box('b', 200, 0)];
  const way = [
    { x: 0, y: 10 },
    ...routeStream({ x: 0, y: 10 }, { x: 200, y: 10 }, ['a', 'b'], modules, 12),
    { x: 200, y: 10 },
  ];
  for (let index = 1; index < way.length; index += 1)
    for (let part = 0; part <= 1; part += 0.02) {
      const x = way[index - 1]!.x + (way[index]!.x - way[index - 1]!.x) * part,
        y = way[index - 1]!.y + (way[index]!.y - way[index - 1]!.y) * part;
      assert.ok(!(x > 75 && x < 125 && y > -64 && y < 64), `crosses at ${x}, ${y}`);
    }
});

test('a signal is followed from a sequencer through one HDMI cable and the module behind it', () => {
  const jack = (id: string, direction: 'in' | 'out', signal: string) => ({
    id,
    label: id,
    xMm: 0,
    yMm: 0,
    direction,
    signal,
  });
  const hand = {
    definitions: [
      { id: 'pipe', ports: [jack('hdmi', 'in', 'CV / gate / clock'), jack('cv1', 'out', 'CV')] },
      { id: 'voice', ports: [jack('pitch', 'in', 'CV')] },
    ],
    instances: [
      { id: 'breakout', definitionId: 'pipe', status: 'owned', values: {} },
      { id: 'voice', definitionId: 'voice', status: 'owned', values: {} },
    ],
    case: { rows: [], banks: [], placements: [] },
    patch: {
      connections: [
        { id: 'cv', from: { instanceId: 'breakout', portId: 'cv1' }, to: { instanceId: 'voice', portId: 'pitch' } },
      ],
      paths: [],
    },
  } as unknown as Project;
  const sequencer = {
    id: 'seq',
    name: 'Sequencer',
    kind: 'gear',
    gear: {
      manufacturer: 'm',
      model: 'n',
      body: { widthMm: 300 },
      top: { ports: [] },
      back: { ports: [jack('pipe', 'out', 'CV / gate / clock')] },
    },
  } as unknown as WiredDesk['things'][number];
  const desk: WiredDesk = {
    atHand: 'a',
    things: [{ id: 'a', name: 'A', kind: 'rack', project: hand }, sequencer],
    cables: [
      {
        id: 'link',
        from: { thing: 'seq', port: 'pipe' },
        to: { thing: 'a', instance: 'breakout', port: 'hdmi' },
        loose: { from: false, to: false },
      },
    ],
  };
  const graph = readSignals(deskPatch(hand, desk));
  assert.equal(followStream(graph, null, 'onwards', null), 'link');
  assert.equal(followStream(graph, 'link', 'onwards', null), 'cv');
  assert.equal(followStream(graph, 'cv', 'back', null), 'link');
});

test('a desk without a rack is one patch of its devices and speakers, and its cable is followed', () => {
  const device = (id: string, out: Port, into: Port) =>
    ({
      id,
      name: id,
      kind: 'gear',
      gear: { manufacturer: 'm', model: id, body: { widthMm: 300 }, top: { ports: [] }, back: { ports: [out, into] } },
    }) as unknown as WiredDesk['things'][number];
  const desk: WiredDesk = {
    atHand: null,
    things: [
      device('drums', port('audio', 'out', 'audio'), port('sync', 'in', 'clock')),
      device('mixer', port('send', 'out', 'audio'), port('in', 'in', 'audio')),
    ],
    cables: [
      {
        id: 'x',
        from: { thing: 'mixer', port: 'in' },
        to: { thing: 'drums', port: 'audio' },
        loose: { from: false, to: false },
      },
    ],
  };
  const wired = deskPatch(NOTHING_PATCHED, desk);
  assert.deepEqual(
    wired.instances.map(({ id }) => id),
    ['drums', 'mixer', 'speakers'],
  );
  const { streams, moduleIds } = readSignals(wired);
  assert.deepEqual(
    streams.map(({ cableId, source, destination, kind }) => [cableId, source.instanceId, destination.instanceId, kind]),
    [['x', 'drums', 'mixer', 'audio']],
  );
  assert.deepEqual(moduleIds, ['drums', 'mixer']);
});

test('pins without a direction are each a node of their own, not one multiple that carries a signal on', () => {
  const { streams } = readSignals(patch('a.gate>b.m1', 'a.pin>b.pin', 'c.pin2>d.pin2'));
  assert.deepEqual(
    streams.map(({ kind, certain }) => [kind, certain]),
    [
      ['gate', true],
      ['unknown', false],
      ['unknown', false],
    ],
  );
});

test('only a cable from a device to itself is within one device, not one looped on a module', () => {
  const project = patch('a.out>a.in', 'b.pin>b.pin2', 'b.out>a.in'),
    device = { ...project.definitions[0]!, id: 'desk:b' };
  const { streams } = readSignals({
    ...project,
    definitions: [...project.definitions, device],
    instances: project.instances.map(one => (one.id === 'b' ? { ...one, definitionId: device.id } : one)),
  });
  assert.deepEqual(
    streams.map(({ withinDevice }) => withinDevice),
    [false, true, false],
  );
});
