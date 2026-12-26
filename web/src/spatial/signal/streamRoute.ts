/** A point and a module as they stand in the arrangement, in millimetres, Y up. */
export type Spot = { x: number; y: number };
export type Obstruction = { id: string; left: number; right: number; bottom: number; top: number };

/** Running over the module a cable belongs to is allowed, but every other way is better. */
const OWN_PANEL_COST = 5;
/** Every corner costs a little, so that a way stays simple. */
const CORNER_COST = 14;

/**
 * The shortest way for a cable from jack to jack that never leads across a module it isn't plugged into, and leaves its
 * own ones by the nearest edge. Returns the corners in between. `clearance` keeps it off the modules it goes around.
 */
export function routeStream(
  from: Spot,
  to: Spot,
  owners: readonly string[],
  modules: readonly Obstruction[],
  clearance: number,
): Spot[] {
  const spots: Spot[] = [from, to];
  for (const { left, right, bottom, top } of modules)
    for (const x of [left - clearance, right + clearance])
      for (const y of [bottom - clearance, top + clearance]) {
        if (!modules.some(module => inside({ x, y }, module))) spots.push({ x, y });
      }
  for (const [jack, id] of [
    [from, owners[0]],
    [to, owners[1]],
  ] as const) {
    const own = modules.find(module => module.id === id);
    if (own)
      spots.push(
        { x: jack.x, y: own.bottom - clearance },
        { x: jack.x, y: own.top + clearance },
        { x: own.left - clearance, y: jack.y },
        { x: own.right + clearance, y: jack.y },
      );
  }

  const cost = spots.map((_, index) => (index === 0 ? 0 : Infinity)),
    before = spots.map(() => -1),
    done = spots.map(() => false);
  for (;;) {
    let nearest = -1;
    for (let index = 0; index < spots.length; index += 1)
      if (!done[index] && cost[index]! < (nearest < 0 ? Infinity : cost[nearest]!)) nearest = index;
    if (nearest < 0 || nearest === 1) break;
    done[nearest] = true;
    for (let index = 1; index < spots.length; index += 1) {
      if (done[index]) continue;
      const next = cost[nearest]! + stretchCost(spots[nearest]!, spots[index]!, owners, modules) + CORNER_COST;
      if (next < cost[index]!) {
        cost[index] = next;
        before[index] = nearest;
      }
    }
  }
  const way: Spot[] = [];
  for (let index = before[1]!; index > 0; index = before[index]!) way.unshift(spots[index]!);
  return way;
}

const inside = ({ x, y }: Spot, { left, right, bottom, top }: Obstruction) =>
  x > left && x < right && y > bottom && y < top;

function stretchCost(a: Spot, b: Spot, owners: readonly string[], modules: readonly Obstruction[]): number {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  let cost = length;
  for (const module of modules) {
    const part = partInside(a, b, module);
    if (part <= 1e-6) continue;
    if (!owners.includes(module.id)) return Infinity;
    cost += part * length * OWN_PANEL_COST;
  }
  return cost;
}

/** How much of a stretch lies inside a module, from 0 to 1. */
function partInside(a: Spot, b: Spot, { left, right, bottom, top }: Obstruction): number {
  let near = 0,
    far = 1;
  for (const [start, way, low, high] of [
    [a.x, b.x - a.x, left, right],
    [a.y, b.y - a.y, bottom, top],
  ] as const) {
    if (Math.abs(way) < 1e-9) {
      if (start <= low || start >= high) return 0;
      continue;
    }
    const first = (low - start) / way,
      second = (high - start) / way;
    near = Math.max(near, Math.min(first, second));
    far = Math.min(far, Math.max(first, second));
  }
  return Math.max(0, far - near);
}
