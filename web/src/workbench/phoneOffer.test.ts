import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phoneOffer } from './phoneOffer.ts';

const examples = [
  { name: 'night-shift', title: 'Night Shift', detail: '', counts: '' },
  { name: 'vile-tensor', title: 'Vile Tensor', detail: '', counts: '' },
];
const thing = (id: string, name = id) => ({ id, name, go() {} });
const offer = (given: Partial<Parameters<typeof phoneOffer>[0]> = {}) =>
  phoneOffer({
    title: { text: 'Night Shift' },
    linked: false,
    examples,
    desk: { racks: [thing('rack')], gear: [] },
    whole() {},
    ...given,
  });
const shownOf = (given: Parameters<typeof offer>[0]) =>
  offer(given)
    .examples.filter(({ shown }) => shown)
    .map(({ name }) => name);

test('the example in view is the one whose racks carry its title, also the second of them', () => {
  assert.deepEqual(shownOf({ title: { text: 'Night Shift' } }), ['night-shift']);
  assert.deepEqual(shownOf({ title: { text: 'Vile Tensor Drums' } }), ['vile-tensor']);
  assert.deepEqual(shownOf({ title: { text: 'Vile Tensorium' } }), []);
});

test('what came from a link is none of the examples, whatever it is called', () => {
  assert.deepEqual(shownOf({ linked: true }), []);
});

test('there are places to go to only with more than one thing, the whole desk first', () => {
  assert.deepEqual(offer().places, []);
  const desk = { racks: [thing('rack')], gear: [thing('tr', 'TR-1000')] };
  assert.deepEqual(
    offer({ desk }).places.map(({ id }) => id),
    ['desk.whole', 'rack', 'tr'],
  );
});
