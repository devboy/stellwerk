import type { PanelSize } from '../motion/pose.ts';
import type { SignalGraph } from './signalGraph.ts';

/** Where a module stands in the signal world, in millimetres around the middle of it all: X with the signal, Y up, Z towards the user. */
export type Standing = {
  x: number;
  y: number;
  z: number;
  /** From 0 for the first source to 1 for the last output. */ stage: number;
};
export type Arrangement = {
  standings: ReadonlyMap<string, Standing>;
  /** Modules in the order the signal reaches them. */
  order: readonly string[];
  /** Cables that lead back to an earlier module. */
  returning: ReadonlySet<string>;
  width: number;
  height: number;
};

/** Between lanes lie the names of the modules above. Where many cables arrive, neighbours stand further apart. */
const GAP = 36,
  GAP_PER_CABLE = 6,
  MOST_GAP = 96,
  LANE_GAP = 170,
  GROUP_GAP = 92;
/** The middle of a module lies at least this far beyond the middle of whatever feeds it. */
const ADVANCE = 110;
/** Between the middles of neighbours in a lane, or the names under narrow ones would run into each other. */
const NAME_ROOM = 118;
/** From the first source to the last output. A short way comes forward less, or perspective would push its modules to the side of what feeds them. */
const DEPTH = 400,
  FULL_DEPTH_STAGES = 4;
/** Ways that run beside the main one stand clearly behind it or in front of it. */
const BEHIND = 230,
  BEFORE = 190;
/**
 * The shape this is laid out for, squarer than a window so that lanes make use of its height and modules stand large. It
 * doesn't follow the window, so that nothing moves when that is resized.
 */
const ASPECT = 1.65;

type Node = { id: string; size: PanelSize; rank: number };
type Edge = { from: string; to: string; cableId: string; weight: number };
type Block = { places: Map<string, { x: number; y: number; z: number }>; width: number; height: number; nodes: Node[] };

/**
 * Arranges patched modules so that every signal runs from left to right, without any two covering each other. The result
 * depends only on the patch: the same cables always give the same picture.
 */
export function arrangeSignals(
  { streams, moduleIds }: SignalGraph,
  sizeOf: (id: string) => PanelSize | null,
  /** Stands behind everything else, wherever it is fed from. */
  last?: string,
): Arrangement {
  const ids = moduleIds.filter(sizeOf),
    known = new Set(ids);
  const edges = streams.flatMap(({ source, destination, cableId, kind }): Edge[] =>
    known.has(source.instanceId) && known.has(destination.instanceId) && source.instanceId !== destination.instanceId
      ? [{ from: source.instanceId, to: destination.instanceId, cableId, weight: kind === 'audio' ? 3 : 1 }]
      : [],
  );
  const returning = findReturns(ids, edges),
    forward = edges.filter(({ cableId }) => !returning.has(cableId));
  const ranks = rankAll(ids, forward);
  if (last !== undefined && ranks.has(last))
    ranks.set(last, Math.max(0, ...[...ranks].flatMap(([id, rank]) => (id === last ? [] : [rank + 1]))));
  const blocks = connectedGroups(ids, edges).map(group =>
    arrangeBlock(
      group.map(id => ({ id, size: sizeOf(id)!, rank: ranks.get(id)! })),
      forward,
    ),
  );
  blocks.sort((a, b) => b.nodes.length - a.nodes.length);

  const { width, height, corners } = pack(blocks);
  const standings = new Map<string, Standing>();
  blocks.forEach(({ places, nodes, ...block }, index) => {
    const last = Math.max(1, ...nodes.map(({ rank }) => rank)),
      { left, top } = corners[index]!;
    for (const { id, rank } of nodes) {
      const { x, y, z } = places.get(id)!,
        stage = rank / last;
      standings.set(id, {
        x: left + x - width / 2,
        y: height / 2 - top - y,
        z: z + (stage - 0.5) * DEPTH * Math.min(1, last / FULL_DEPTH_STAGES, block.width / width),
        stage,
      });
    }
  });
  const position = new Map(ids.map((id, index) => [id, index]));
  const order = [...ids].sort((a, b) => ranks.get(a)! - ranks.get(b)! || position.get(a)! - position.get(b)!);
  return { standings, order, returning, width, height };
}

/** Cables that close a loop. Starting where nothing comes in, the first cable to lead back to where the signal has been is one. */
function findReturns(ids: readonly string[], edges: readonly Edge[]): Set<string> {
  const returns = new Set<string>(),
    state = new Map<string, 'open' | 'done'>(),
    fed = new Set(edges.map(({ to }) => to));
  const visit = (id: string) => {
    state.set(id, 'open');
    for (const { from, to, cableId } of edges) {
      if (from !== id) continue;
      if (state.get(to) === 'open') returns.add(cableId);
      else if (!state.has(to)) visit(to);
    }
    state.set(id, 'done');
  };
  for (const id of [...ids.filter(id => !fed.has(id)), ...ids]) if (!state.has(id)) visit(id);
  return returns;
}

/** How many modules a signal has passed at most before it gets here. Sources stand right before what they feed. */
function rankAll(ids: readonly string[], edges: readonly Edge[]): Map<string, number> {
  const ranks = new Map(ids.map(id => [id, 0]));
  for (let changed = true; changed;) {
    changed = false;
    for (const { from, to } of edges)
      if (ranks.get(to)! <= ranks.get(from)!) {
        ranks.set(to, ranks.get(from)! + 1);
        changed = true;
      }
  }
  for (const id of ids)
    if (!edges.some(({ to }) => to === id))
      ranks.set(id, Math.min(Infinity, ...edges.filter(({ from }) => from === id).map(({ to }) => ranks.get(to)! - 1)));
  for (const [id, rank] of ranks) if (rank === Infinity) ranks.set(id, 0);
  return ranks;
}

/** Puts groups on shelves, the largest first, so that all of them together come closest to the shape of the picture. */
function pack(blocks: readonly { width: number; height: number }[]) {
  const onShelves = (room: number) => {
    const shelves: { left: number; top: number; height: number }[] = [],
      corners: { left: number; top: number }[] = [];
    let width = 0,
      height = 0;
    for (const block of blocks) {
      let shelf = shelves.find(({ left }) => left + block.width <= room);
      if (!shelf) {
        shelves.push((shelf = { left: 0, top: height ? height + GROUP_GAP : 0, height: block.height }));
        height = shelf.top + block.height;
      }
      corners.push({ left: shelf.left, top: shelf.top });
      shelf.left += block.width + GROUP_GAP;
      width = Math.max(width, shelf.left - GROUP_GAP);
    }
    return { width, height, corners };
  };
  const size = ({ width, height }: { width: number; height: number }) => Math.max(width / ASPECT, height);
  let best = onShelves(Infinity),
    room = 0;
  for (const block of blocks) {
    room += block.width + GROUP_GAP;
    const tried = onShelves(Math.max(room, ...blocks.map(({ width }) => width)));
    if (size(tried) < size(best) - 1e-6) best = tried;
  }
  return best;
}

function connectedGroups(ids: readonly string[], edges: readonly Edge[]): string[][] {
  const groups: string[][] = [],
    seen = new Set<string>();
  for (const first of ids) {
    if (seen.has(first)) continue;
    const group = [first];
    seen.add(first);
    for (const id of group)
      for (const { from, to } of edges) {
        const other = from === id ? to : to === id ? from : null;
        if (other && !seen.has(other)) {
          seen.add(other);
          group.push(other);
        }
      }
    groups.push(ids.filter(id => group.includes(id)));
  }
  return groups;
}

const laneCount = (modules: number) =>
  modules < 3 ? 1 : modules < 7 ? 2 : Math.min(6, Math.max(3, Math.round(Math.sqrt(modules / 2.2))));

/** Gives every module a lane, improving one at a time until none can be better off elsewhere. */
function arrangeBlock(nodes: Node[], allEdges: readonly Edge[]): Block {
  const sorted = nodes
    .map((node, index) => ({ node, index }))
    .sort((a, b) => a.node.rank - b.node.rank || a.index - b.index)
    .map(({ node }) => node);
  const own = new Set(sorted.map(({ id }) => id)),
    edges = allEdges.filter(({ from }) => own.has(from)),
    lanes = laneCount(sorted.length);
  const middle = lanes >> 1,
    chosen = sorted.map((_, index) => (lanes === 1 ? 0 : (middle + index) % lanes));
  let best = placeInLanes(sorted, edges, chosen, lanes);
  for (let improved = true, round = 0; improved && round < 12; round += 1) {
    improved = false;
    for (let index = 0; index < sorted.length; index += 1) {
      const kept = chosen[index]!;
      let winner = kept;
      for (let lane = 0; lane < lanes; lane += 1) {
        if (lane === kept) continue;
        chosen[index] = lane;
        const tried = placeInLanes(sorted, edges, chosen, lanes);
        if (tried.cost < best.cost - 1e-6) {
          best = tried;
          winner = lane;
          improved = true;
        }
      }
      chosen[index] = winner;
    }
  }
  setDepths(best.places, edges);
  return { ...best, nodes: sorted };
}

/** The lane that carries most, above all sound, is the main one. What is above it steps back, what is below comes forward. */
function setDepths(places: Block['places'], edges: readonly Edge[]) {
  const carried = new Map<number, number>();
  for (const { from, to, weight } of edges)
    for (const id of [from, to]) {
      const { y } = places.get(id)!;
      carried.set(y, (carried.get(y) ?? 0) + weight);
    }
  const main = [...carried].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
  for (const place of places.values()) place.z = place.y < main ? -BEHIND : place.y > main ? BEFORE : 0;
}

type Placed = Omit<Block, 'nodes'> & { cost: number };

function placeInLanes(
  nodes: readonly Node[],
  edges: readonly Edge[],
  chosen: readonly number[],
  lanes: number,
): Placed {
  const ends = new Array<number>(lanes).fill(0),
    middles = new Array<number>(lanes).fill(-Infinity),
    places: Block['places'] = new Map(),
    sizes = new Map(nodes.map(({ id, size }) => [id, size]));
  const gapBeside = (id: string) =>
    Math.min(
      MOST_GAP,
      GAP + GAP_PER_CABLE * edges.reduce((sum, { from, to }) => sum + (from === id || to === id ? 1 : 0), 0),
    );
  const tallest = Math.max(...nodes.map(({ size }) => size.height)),
    used = [...new Set(chosen)].sort((a, b) => a - b);
  for (const [index, { id, size }] of nodes.entries()) {
    const lane = chosen[index]!;
    let x = Math.max(ends[lane]! + size.width / 2, middles[lane]! + NAME_ROOM);
    for (const { from, to } of edges) if (to === id) x = Math.max(x, (places.get(from)?.x ?? 0) + ADVANCE);
    ends[lane] = x + size.width / 2 + gapBeside(id);
    middles[lane] = x;
    places.set(id, { x, y: used.indexOf(lane) * (tallest + LANE_GAP) + tallest / 2, z: 0 });
  }
  const width = Math.max(...nodes.map(({ id, size }) => places.get(id)!.x + size.width / 2)),
    height = used.length * (tallest + LANE_GAP) - LANE_GAP;
  let cost = Math.max(width / ASPECT, height) * 2.2;
  for (const { from, to, weight } of edges) {
    const a = places.get(from)!,
      b = places.get(to)!;
    cost += 0.12 * Math.abs(b.x - a.x) + 0.3 * weight * Math.abs(b.y - a.y);
    for (const { id } of nodes)
      if (id !== from && id !== to && passesOver(a, b, places.get(id)!, sizes.get(id)!)) cost += 90;
  }
  return { places, width, height, cost };
}

/** Whether the straight way between two modules leads across a third one. */
function passesOver(
  a: { x: number; y: number },
  b: { x: number; y: number },
  middle: { x: number; y: number },
  { width, height }: PanelSize,
): boolean {
  // Most modules are nowhere near the way, which its ends already tell; this runs for every cable and module.
  if (
    Math.max(a.x, b.x) < middle.x - width / 2 ||
    Math.min(a.x, b.x) > middle.x + width / 2 ||
    Math.max(a.y, b.y) < middle.y - height / 2 ||
    Math.min(a.y, b.y) > middle.y + height / 2
  )
    return false;
  let near = 0,
    far = 1;
  for (const [start, way, low, high] of [
    [a.x, b.x - a.x, middle.x - width / 2, middle.x + width / 2],
    [a.y, b.y - a.y, middle.y - height / 2, middle.y + height / 2],
  ] as const) {
    if (Math.abs(way) < 1e-9) {
      if (start < low || start > high) return false;
      continue;
    }
    const first = (low - start) / way,
      second = (high - start) / way;
    near = Math.max(near, Math.min(first, second));
    far = Math.min(far, Math.max(first, second));
  }
  return near < far;
}
