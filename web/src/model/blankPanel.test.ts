import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition } from '../generated/contracts.ts';
import { jackWords, takesNoPlug } from './blankPanel.ts';

const blank = { standIn: true, ports: [] } as unknown as Definition,
  kept = { standIn: true, ports: [{}] } as unknown as Definition,
  real = { ports: [] } as unknown as Definition;

test('only a plain panel without jacks refuses a plug and says it has none yet', () => {
  assert.deepEqual([blank, kept, real].map(takesNoPlug), [true, false, false]);
  assert.equal(jackWords(blank, 0), 'No jacks yet');
  assert.equal(jackWords(kept, 1), '1 free jack');
  assert.equal(jackWords(real, 0), '0 free jacks');
});
