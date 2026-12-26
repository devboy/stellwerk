/**
 * The group a file of the user's folder belongs to by its name: what is left without the number it is ordered by and
 * without its last part, as `1-night-front.jpg` and `2-night-lineup.jpg` are both of `night`.
 */
export function groupByName(name: string): string | undefined {
  const parts = name
    .replace(/\.[^.]*$/, '')
    .replace(/^\d+[-_ ]+/, '')
    .split(/[-_ ]+/);
  return parts.length > 1 ? parts.slice(0, -1).join('-').toLowerCase() : undefined;
}
