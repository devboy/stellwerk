import { matches } from './text.mjs';

/** Only the code that reads a user's own export names the site, as where those facts came from. */
const importsAnExport = file => file === 'web/src/model/libraryDraft.ts' || file.startsWith('internal/modulargridcsv/');

export const forbiddenSources = repository =>
  matches(repository, file => !importsAnExport(file), /modulargrid\.net/gi, 'ModularGrid is not a source');
