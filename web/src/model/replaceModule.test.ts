import assert from 'node:assert/strict';
import test from 'node:test';
import { SHALLOW_FORMATS } from '../generated/contracts.ts';
import { standsInFor } from './replaceModule.ts';
import { patched } from './testProject.ts';

test('only a module of the same height can take the place of another', () => {
  const project = patched(),
    missing = { ...project.definitions[0]!, id: 'gone', ports: [], controls: [] };
  const same = { ...missing, id: 'same' },
    shallow = { ...missing, id: 'shallow', panelHeightMm: SHALLOW_FORMATS['1u-intellijel'].panelHeightMm };
  assert.deepEqual(
    standsInFor(project, missing, [same, shallow]).map(({ id }) => id),
    ['same'],
  );
});
