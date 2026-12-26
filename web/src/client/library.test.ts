import assert from 'node:assert/strict';
import test from 'node:test';
import { setBackend, type AppBackend } from '../backend/index.ts';
import type { LibraryModules } from '../generated/contracts.ts';
import { libraryModule, loadModules } from './library.ts';

const answers = (loadModules: () => Promise<LibraryModules>) => setBackend({ loadModules } as unknown as AppBackend);

test('a module that does not come is given up, and asked for anew the next time', async () => {
  answers(async () => {
    throw new TypeError('offline');
  });
  await assert.rejects(loadModules(['maker/a']), /could not be loaded/);
  answers(async () => ({ modules: [{ id: 'maker/a' } as LibraryModules['modules'][number]] }));
  await loadModules(['maker/a']);
  assert.equal(libraryModule('maker/a')?.id, 'maker/a');
});

test('whoever waits for a module that hangs is told after a while', async () => {
  answers(() => new Promise(() => {}));
  await assert.rejects(loadModules(['maker/b'], 5), /could not be loaded/);
});
