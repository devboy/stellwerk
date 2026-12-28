import assert from 'node:assert/strict';
import test from 'node:test';
import { cable, patched } from '../model/testProject.ts';
import { emphasise } from './cableEmphasis.ts';

const project = patched(cable('a', 'one.out', 'two.in'), cable('b', 'two.out', 'three.in'));
const looked = (changes: Partial<Parameters<typeof emphasise>[0]>) => ({
  rack: { project } as Parameters<typeof emphasise>[0]['rack'],
  highlightedCables: null,
  lit: null,
  presentation: { faceplateOpacity: 1, cables: 'all' as const },
  cableInHand: null,
  ...changes,
});

test('a cable that has stepped back comes forward while it is pointed at, and pointing alone steps none back', () => {
  const tagged = looked({ highlightedCables: new Set(['a']) });
  assert.deepEqual(emphasise(tagged, { cableId: 'b' }).lit, new Set(['a', 'b']));
  assert.equal(emphasise(looked({}), { cableId: 'b' }).lit, null);
});

test('where the rack sinks into dusk only marked cables stay, but choosing among racks leaves all', () => {
  const shown = (look: 'compare' | 'choose') =>
    emphasise(
      looked({
        lit: { look, instanceIds: [] },
        rack: { project, marks: [{ kind: 'added', cableId: 'b' }] } as unknown as Parameters<
          typeof emphasise
        >[0]['rack'],
      }),
      null,
    ).lit;
  assert.deepEqual(shown('compare'), new Set(['b']));
  assert.equal(shown('choose'), null);
});
