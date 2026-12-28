import assert from 'node:assert/strict';
import test from 'node:test';
import type { Port } from '../generated/contracts.ts';
import { cableWords } from './cableWords.ts';

const jack = (direction: Port['direction'], more: Partial<Port> = {}): Port => ({
  id: 'j',
  label: 'J',
  xMm: 0,
  yMm: 0,
  direction,
  signal: 'MIDI',
  ...more,
});

test('a MIDI cable names both plugs and the wiring that is known', () => {
  const din = jack('out', { socket: 'din-ring' });
  assert.equal(cableWords(din, jack('in', { midiType: 'A' })), 'MIDI, DIN to 3.5 mm TRS type A');
  assert.equal(cableWords(din, jack('in', { socket: 'din' })), 'MIDI, DIN');
  assert.equal(cableWords(jack('out'), jack('in')), 'MIDI, 3.5 mm TRS');
  assert.equal(
    cableWords(jack('out', { signal: 'CV' }), jack('in', { signal: 'CV', socket: '6.35' })),
    '3.5 to 6.35 mm',
  );
});
