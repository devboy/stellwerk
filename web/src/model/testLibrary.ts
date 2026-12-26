import { readdirSync, readFileSync } from 'node:fs';
import type { Definition } from '../generated/contracts.ts';

const library = new URL('../../../data/library/', import.meta.url);

/** One module of the public library. */
export const libraryModule = (id: string): Definition =>
  JSON.parse(readFileSync(new URL(`${id}/module.json`, library), 'utf8'));

/** Every module of the public library. */
export const libraryModules = (): Definition[] =>
  readdirSync(library, { withFileTypes: true })
    .filter(maker => maker.isDirectory() && maker.name !== 'cases')
    .flatMap(maker =>
      readdirSync(new URL(`${maker.name}/`, library)).map(model => libraryModule(`${maker.name}/${model}`)),
    );
