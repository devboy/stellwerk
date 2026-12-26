import type { Project } from '../generated/contracts';

type Keyed = { id?: unknown; instanceId?: unknown };

/** What a list item is, so that it is compared with its former self even if the list changed around it. */
const keyOf = (item: unknown, index: number): unknown =>
  item && typeof item === 'object' ? ((item as Keyed).id ?? (item as Keyed).instanceId ?? index) : index;

/**
 * `next`, with every part that equals its counterpart in `previous` replaced by that one. So whatever did not change
 * stays the same object, and the result is `previous` itself exactly if both say the same. It knows no field by name.
 */
function shared<Value>(previous: unknown, next: Value): Value {
  if (
    Object.is(previous, next) ||
    !previous ||
    !next ||
    typeof previous !== 'object' ||
    typeof next !== 'object' ||
    Array.isArray(previous) !== Array.isArray(next)
  )
    return next;
  if (Array.isArray(next)) {
    const before = previous as unknown[],
      at = new Map(before.map((item, index) => [keyOf(item, index), item]));
    const items = next.map((item, index) => shared(at.get(keyOf(item, index)), item));
    return (
      items.length === before.length && items.every((item, index) => item === before[index]) ? before : items
    ) as Value;
  }
  const before = previous as Record<string, unknown>,
    after = next as Record<string, unknown>,
    keys = Object.keys(after);
  let same = keys.length === Object.keys(before).length;
  const merged: Record<string, unknown> = {};
  for (const key of keys) {
    merged[key] = shared(before[key], after[key]);
    same &&= Object.hasOwn(before, key) && merged[key] === before[key];
  }
  return (same ? before : merged) as Value;
}

export const projectsEqual = (left: Project, right: Project): boolean => shared(left, right) === left;

/** Whether both have the same modules standing and patched in the same case, however their modules look by now. */
export const sameContent = (left: Project, right: Project): boolean =>
  projectsEqual({ ...left, definitions: [] }, { ...right, definitions: [] });

export function preserveProjectReferences<Response extends { project: Project }>(
  previous: Project,
  response: Response,
): Response {
  return { ...response, project: shared(previous, response.project) };
}
