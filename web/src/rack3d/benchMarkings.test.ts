import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition } from '../generated/contracts';
import { getBenchMarkingStyle } from './benchMarkings.ts';

const definition = (id: string): Definition => ({ id }) as Definition;

test('provides four structurally labeled Quad VCA channels without inventing anchors', () => {
  const style = getBenchMarkingStyle(definition('intellijel/quad-vca'));
  assert.ok(style);
  assert.deepEqual(
    style.markings.filter(({ text }) => /^VCA [1-4]$/.test(text)).map(({ text }) => text),
    ['VCA 1', 'VCA 2', 'VCA 3', 'VCA 4'],
  );
  assert.equal(style.markings.filter(({ text }) => text === 'CV AMT').length, 4);
  assert.equal(style.markings.filter(({ text }) => text === 'BOOST').length, 4);
  assert.equal(style.markings.filter(({ text }) => text === 'LEVEL').length, 4);
  assert.ok(style.markings.some(({ text }) => text === 'SIGNAL INPUTS'));
  assert.ok(style.markings.some(({ text }) => text === 'CASCADED OUTPUTS'));
});

test('provides dual C-012 channel order and edge-selection markings', () => {
  const style = getBenchMarkingStyle(definition('ladik/c-012'));
  assert.ok(style);
  assert.deepEqual(
    style.markings.filter(({ text }) => text === 'A' || text === 'B').map(({ text }) => text),
    ['A', 'B'],
  );
  const { markings } = style;
  for (const channel of [0, 1]) {
    const offset = channel * 51.4;
    const sequence = markings.filter(
      ({ text, yMm }) =>
        ['IN', 'TIME', 'UP  BOTH  DOWN', 'OUT'].includes(text) && yMm >= offset + 10 && yMm < offset + 61,
    );
    assert.deepEqual(
      sequence.map(({ text }) => text),
      ['IN', 'TIME', 'UP  BOTH  DOWN', 'OUT'],
    );
  }
});

test('does not apply bench artwork conventions to unrelated modules', () => {
  assert.equal(getBenchMarkingStyle(definition('mutable-instruments/ripples')), undefined);
});
