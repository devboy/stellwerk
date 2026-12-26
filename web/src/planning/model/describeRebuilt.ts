import type { Project } from '../../generated/contracts.ts';
import { compareRacks, type ModuleChange } from './compareRacks.ts';

const SAID: Record<ModuleChange['kind'], string> = {
  added: 'is new',
  removed: 'is missing',
  moved: 'has moved',
  turned: 'is turned',
  refaced: 'has another panel',
};
const NAMED = 2;

/** What someone has done to the modules or the case, as in "Perkons Voice is missing". */
export function describeRebuilt(before: Project, after: Project): string {
  const { modules } = compareRacks(before, after),
    named = modules.slice(0, NAMED).map(({ name, kind }) => `${name} ${SAID[kind]}`),
    more = modules.length - named.length;
  return named.length
    ? `${named.join(', ')}${more ? ` and ${more} more changed` : ''}`
    : 'the case or a detail of a module is different';
}
