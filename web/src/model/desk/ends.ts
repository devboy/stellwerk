/**
 * The ids by which a view knows what is on the desk: what belongs to the rack at hand keeps its own, and what belongs to
 * another thing carries that thing's id before it, as a rack and its variation have the same module ids.
 */
const APART = '/';

export const scoped = (thing: string, id: string) => `${thing}${APART}${id}`;

/** The thing and the id within it; no thing for what is the rack's at hand, or a device's own. */
export function unscoped(id: string): { thing: string | null; own: string } {
  const at = id.indexOf(APART);
  return at < 0 ? { thing: null, own: id } : { thing: id.slice(0, at), own: id.slice(at + 1) };
}
