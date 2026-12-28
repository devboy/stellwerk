import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestTags, usedLately } from './tagSuggestions.ts';
import type { Tag } from './tags.ts';

const tag = (label: string): Tag => ({ id: label, label, color: '#111111', annotation: '', connectionIds: [] }),
  known = { tags: ['Clock', 'Drums', 'Bass', 'Sub bass'].map(tag), recent: ['Bassline', 'drums'], carried: ['Clock'] };
const names = (typed: string, more: Partial<typeof known> = {}) =>
  suggestTags({ ...known, ...more }, typed).map(({ name, fresh }) => (fresh ? `+${name}` : name));

test('with nothing typed, what was used lately comes first and what the cable has is left out', () => {
  assert.deepEqual(names(''), ['Bassline', 'Drums', 'Bass', 'Sub bass']);
  assert.deepEqual(names('', { carried: ['Bassline', 'Drums'] }), ['Clock', 'Bass', 'Sub bass']);
});

test('typing narrows them: the same word, then tags here, then those from elsewhere, then the text itself', () => {
  assert.deepEqual(names('ba'), ['Bass', 'Sub bass', 'Bassline', '+ba']);
  assert.deepEqual(names('bassline'), ['Bassline']);
  assert.deepEqual(names(' BASS '), ['Bass', 'Sub bass', 'Bassline']);
  assert.deepEqual(names('Zebra'), ['+Zebra']);
});

test('what the cable has is not offered again, not even as a new word', () => {
  assert.deepEqual(names('clock'), []);
});

test('the last used name is the first, once, and only so many are kept', () => {
  assert.deepEqual(usedLately(['Bass', 'Clock'], ['Lead', 'bass'], 3), ['bass', 'Lead', 'Clock']);
  assert.deepEqual(usedLately(['Bass', 'Clock'], ['Lead'], 2), ['Lead', 'Bass']);
});
