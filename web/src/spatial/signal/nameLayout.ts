/**
 * Where the names of the signal world go: none over another, each at its module. A name keeps its size, so where there
 * is no room for all of them near their modules, the less important ones step out until one comes closer.
 */

/** What keeps clear of the bar at the top, and how much further a name goes before it moves over its module. */
const TOP_PX = 60,
  RATHER_BELOW_PX = 48,
  EDGE_PX = 4,
  /** Further than this from its module a name reads as another one's. */
  FAR_PX = 72;

export type Name = {
  /** The middle of the module, and where the name starts under it or ends over it. */
  x: number;
  y: number;
  above: number;
  width: number;
  height: number;
  /** The higher, the longer it stays when room runs out. */
  weight: number;
};
export type Place = { left: number; top: number };

type Box = Place & { right: number; bottom: number };

/** `floor` is where the bars at the bottom begin, `wide` the width of the picture. */
export function layNames(names: readonly Name[], floor: number, wide: number): (Place | null)[] {
  const all = names.map((_, index) => index);
  const reading = all.sort((a, b) => names[a]!.y - names[b]!.y || names[a]!.x - names[b]!.x);
  const together = lay(names, reading, floor, wide, Infinity);
  if (together.every(place => !place || place.away <= FAR_PX)) return together;
  const weighty = [...reading].sort((a, b) => names[b]!.weight - names[a]!.weight);
  return lay(names, weighty, floor, wide, FAR_PX);
}

/** Places them one after another, leaving out those that would end up further than `far` from their module. */
function lay(names: readonly Name[], order: readonly number[], floor: number, wide: number, far: number) {
  const taken: Box[] = [];
  const places: ((Place & { away: number }) | null)[] = names.map(() => null);
  for (const index of order) {
    const { x, y, above, width, height } = names[index]!,
      // A name of a module in sight stays whole in the window; one outside it goes out with its module.
      seen = x > 0 && x < wide,
      left = seen ? Math.max(EDGE_PX, Math.min(wide - width - EDGE_PX, x - width / 2)) : x - width / 2;
    /** The first free place from `top` on, going down or up. */
    const free = (top: number, way: 1 | -1) => {
      for (
        let other;
        (other = taken.find(
          box => left < box.right && left + width > box.left && top < box.bottom && top + height > box.top,
        ));
      )
        top = way > 0 ? other.bottom + 2 : other.top - height - 2;
      return top;
    };
    const under = free(y, 1),
      over = free(above - height, -1);
    const out = (top: number) => (top < TOP_PX || top + height > floor ? floor : 0);
    const below = under - y + out(under) <= above - height - over + RATHER_BELOW_PX + out(over),
      top = below ? under : over,
      away = below ? under - y : above - height - over;
    if (seen && away > far) continue;
    taken.push({ left, top, right: left + width, bottom: top + height });
    places[index] = { left, top, away: seen ? away : 0 };
  }
  return places;
}
