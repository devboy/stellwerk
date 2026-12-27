/**
 * What may be done with the chosen modules, told by where they are and by the locks. Menu, keys and messages ask here.
 */
import type { Project } from '../generated/contracts.ts';
import { indexProject } from './projectIndex.ts';

export type ModuleRights = {
  /** All of them are in the rack, and may lie on the desk as they are. */
  park: boolean;
  remove: boolean;
  /** Why neither may be done now: the whole rack is held, or these modules are. */
  held: 'rack' | 'modules' | null;
};

export function moduleRights(project: Project, ids: readonly string[], rackLocked: boolean): ModuleRights {
  const { instances, placements } = indexProject(project),
    chosen = ids.flatMap(id => instances.get(id) ?? []);
  const some = chosen.length > 0;
  return {
    park: some && chosen.every(({ id, status }) => placements.has(id) && (status === 'owned' || status === 'off-rack')),
    remove: some,
    held: rackLocked ? 'rack' : chosen.some(({ locked }) => locked) ? 'modules' : null,
  };
}
