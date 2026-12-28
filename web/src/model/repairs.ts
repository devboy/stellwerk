/**
 * What a step has mended stays mended when it is taken back or made again. The core never lets a rack get worse, so a
 * state that brings a defect back could not be saved.
 */
import type { Project } from '../generated/contracts.ts';

/** The modules that belong to the rack and have no place in it, as some older racks hold them. */
function unplaced(project: Project): ReadonlySet<string> {
  const placed = new Set(project.case.placements.map(({ instanceId }) => instanceId));
  return new Set(project.instances.flatMap(({ id, status }) => (status === 'owned' && !placed.has(id) ? [id] : [])));
}

/**
 * `target` as it can be saved over `current`: a module that would be without its place again lies on the desk, which is
 * where it was seen. The target itself if there is none.
 */
export function withRepairs(target: Project, current: Project): Project {
  const before = unplaced(target);
  if (!before.size) return target;
  const still = unplaced(current),
    mended = new Set([...before].filter(id => !still.has(id)));
  if (!mended.size) return target;
  return {
    ...target,
    instances: target.instances.map(item => (mended.has(item.id) ? { ...item, status: 'off-rack' } : item)),
  };
}
