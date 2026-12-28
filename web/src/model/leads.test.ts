import assert from 'node:assert/strict';
import test from 'node:test';
import type { Port, Project } from '../generated/contracts.ts';
import { takeLooseCable, takeNewCable, whyUnpluggable, type CableInHand } from './cableInHand.ts';
import { cableWords } from './cableWords.ts';
import { planned, refused, snapshot } from './edits/testSnapshot.ts';
import { cableJoint, FULL_PIN, MOST_CLIPS } from './leads.ts';
import { cable, jack, patched } from './testProject.ts';

const pin = (id: string, direction: Port['direction'] = 'both'): Port => ({
  id,
  label: id,
  xMm: 0,
  yMm: 0,
  direction,
  socket: 'pin',
});

/** The test rack, each of whose modules has pins beside its jacks: `tip` sends, the others say no direction. */
function withPins(...connections: Parameters<typeof patched>): Project {
  const project = patched(...connections),
    pins = [...Array.from({ length: MOST_CLIPS + 1 }, (_, index) => pin(`pin${index}`)), pin('tip', 'out')];
  return {
    ...project,
    definitions: project.definitions.map(definition => ({ ...definition, ports: [...definition.ports, ...pins] })),
  };
}

const end = (name: string) => {
  const [instance, port] = name.split('.');
  return { instance, jack: port! };
};
const plug = (project: Project, from: string, to: string) =>
  planned('plug_cable', { from: end(from), to: end(to) }, snapshot({ project }));

test('a clip lead goes from pin to pin, and nothing goes from a pin to a jack', () => {
  const project = withPins();
  assert.equal(refused(plug(project, 'a.pin0', 'b.in1')), 'A clip lead only goes from pin to pin');
  assert.equal(refused(plug(project, 'a.out1', 'b.pin0')), 'A clip lead only goes from pin to pin');
  assert.equal(refused(plug(project, 'a.pin0', 'b.pin0')), null);
});

test(`a pin takes ${MOST_CLIPS} clips and no more, while a jack goes on stacking`, () => {
  const full = withPins(...Array.from({ length: MOST_CLIPS }, (_, i) => cable(`c${i}`, 'a.pin0', `b.pin${i}`)));
  assert.equal(refused(plug(withPins(...full.patch.connections.slice(1)), 'a.pin0', 'c.pin0')), null);
  assert.equal(refused(plug(full, 'a.pin0', 'c.pin0')), FULL_PIN);
  assert.equal(refused(plug(full, 'c.pin0', 'a.pin0')), FULL_PIN);
  // The cable that is moved does not count against the pin it stays on.
  const moved = planned(
    'replug_cable',
    { cable: 'c0', from: end('a.pin0'), to: end('c.pin0') },
    snapshot({ project: full }),
  );
  assert.equal(refused(moved), null);
  const stacked = withPins(...Array.from({ length: MOST_CLIPS }, (_, i) => cable(`c${i}`, 'a.out1', `b.mult${i}`)));
  assert.equal(refused(plug(stacked, 'a.out1', 'c.in1')), null);
});

test('the lead in hand is settled by where it was taken, or by the first end that went in', () => {
  const project = withPins(),
    like = { color: '#83bbff' },
    why = (hand: CableInHand, at: string) => whyUnpluggable(project, hand, jack(at));
  assert.match(why(takeLooseCable({ ...like, lead: 'clip' }), 'a.in1')!, /only holds on to a pin/);
  assert.match(why(takeLooseCable({ ...like, lead: 'patch' }), 'a.pin0')!, /Only a clip lead/);
  // Taken with the key over nothing, it can still become either.
  assert.equal(why(takeLooseCable(like), 'a.in1'), null);
  assert.equal(why(takeLooseCable(like), 'a.pin0'), null);
  assert.match(why(takeNewCable(jack('a.pin0'), like), 'b.in1')!, /pin to pin/);
  assert.equal(why(takeNewCable(jack('a.pin0'), like), 'b.pin0'), null);
});

test('a lead between pins that give no direction is said to be pin to pin and drawn without an arrow', () => {
  const project = withPins(),
    between = (from: string, to: string) => cableJoint(project, { from: jack(from), to: jack(to) });
  assert.equal(between('a.pin0', 'b.pin0'), '–');
  assert.equal(between('a.tip', 'b.pin0'), '→');
  assert.equal(between('a.out1', 'b.in1'), '→');
  const [a, b] = [pin('a'), pin('b')];
  assert.equal(cableWords(a, b), 'clip lead, pin to pin');
});
