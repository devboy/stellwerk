import type { Definition, Instance, Placement, Project } from '../generated/contracts.ts';
import { parkModules, rotateModules, withDefinitions } from './commands.ts';
import { planPlacement } from './placementPlan.ts';
import { groupPlacement, HAND_BANK, ladder, mounts } from './placement.ts';
import { indexProject } from './projectIndex.ts';
import { takenUp, withOfferedRows } from './offeredRows.ts';
import { formatOf, takes } from './rowFormat.ts';

export type Point = { x: number; y: number };

/** Where every module of a block stands in it: rows down and HP along. */
export type Formation = ReadonlyMap<string, { rows: number; hp: number }>;

/** One or several modules in the user's hand. Nothing in the project changes until they are put down somewhere else. */
export type ModulesInHand = {
  ids: readonly string[];
  /** The one the hand holds; the others keep their places relative to it. */
  leader: string;
  /** Where the hand holds the leader, in millimetres from its top left corner as it is seen. Null for its middle. */
  grip: Point | null;
  /** The ones that are not in the project yet: from the library, or copies. */
  added: readonly Instance[];
  /** The modules of those from the library that the rack does not hold yet. */
  definitions?: readonly Definition[];
  /** How copies stand to each other, as their originals do. Null while the places in the rack say so. */
  formation: Formation | null;
  turned: boolean;
};

/** A module that is not in the project yet. */
export const newInstance = (
  definitionId: string,
  { variant, rotationDeg }: Pick<Instance, 'variant' | 'rotationDeg'> = {},
): Instance => ({
  id: `instance-${crypto.randomUUID()}`,
  definitionId,
  status: 'off-rack',
  values: {},
  ...(variant ? { variant } : {}),
  ...(rotationDeg ? { rotationDeg } : {}),
});

/** External gear has no panel that could go into the rack. */
export const canCopy = mounts;

/** Copies of modules as one block in the hand, standing to each other and turned as their originals, without cables. Null if there is nothing to copy. */
export function copiesInHand(
  project: Project,
  ids: readonly string[],
  leader: string,
  grip: Point | null,
): ModulesInHand | null {
  const { instances } = indexProject(project),
    originals = ids.flatMap(id => {
      const found = instances.get(id);
      return found && canCopy(found) ? [found] : [];
    });
  if (!originals.length) return null;
  const first = originals.find(({ id }) => id === leader) ?? originals[0]!;
  const standing = offsetsInHand(project, {
    ids: originals.map(({ id }) => id),
    leader: first.id,
    grip: null,
    added: [],
    formation: null,
    turned: false,
  });
  const copies = originals.map(original => ({ original, copy: newInstance(original.definitionId, original) }));
  return {
    ids: copies.map(({ copy }) => copy.id),
    leader: copies.find(({ original }) => original === first)!.copy.id,
    grip,
    added: copies.map(({ copy }) => copy),
    formation: new Map(copies.map(({ original, copy }) => [copy.id, standing.get(original.id)!])),
    turned: false,
  };
}

/** Where the hand is pointing. */
export type Aim = { on: 'row'; rowId: string; xHp: number } | { on: 'desk' } | { on: 'nowhere' };

/** What putting the modules down here would do. */
export type DropPlan = {
  aim: Aim;
  placements: readonly Placement[];
  /** Modules that would have to make room, with where they are now. */
  displaced: readonly { id: string; from: Placement; to: Placement }[];
  /** Why it is not possible here, or null. */
  error: string | null;
  /** False where the modules came from. */
  changes: boolean;
};

export const NOWHERE: Aim = { on: 'nowhere' };

export const sameAim = (a: Aim, b: Aim) =>
  a.on === b.on && (a.on !== 'row' || (b.on === 'row' && a.rowId === b.rowId && a.xHp === b.xHp));

/** The project with what the hand brings: a module from the library exists already, and a turned block is turned. */
function withHandModules(project: Project, hand: ModulesInHand): Project {
  const unknown = hand.added.filter(({ id }) => !project.instances.some(instance => instance.id === id));
  const held = withDefinitions(project, hand.definitions ?? []),
    present = unknown.length ? { ...held, instances: [...held.instances, ...unknown] } : held;
  return hand.turned ? rotateModules(present, hand.ids) : present;
}

/**
 * The project as it looks while the hand is full. Where no row takes a 1U module in the hand, the case offers rows that
 * do.
 */
export function projectWithHand(project: Project, hand: ModulesInHand | null): Project {
  if (!hand) return project;
  const held = withHandModules(project, hand),
    { definitionOf } = indexProject(held);
  let shown = held.case;
  for (const id of hand.ids) {
    const definition = definitionOf(id),
      format = definition && formatOf(definition);
    if (format && !shown.rows.some(row => row.format === format)) shown = withOfferedRows(shown, format);
  }
  return shown === held.case ? held : { ...held, case: shown };
}

export function handStillExists(project: Project, { ids, added }: ModulesInHand): boolean {
  return added.length > 0 || ids.every(id => project.instances.some(instance => instance.id === id));
}

/** Why these modules cannot be picked up, or null. */
export function heldInPlace(
  project: Project,
  ids: readonly string[],
): { reason: 'locked' | 'external'; id: string } | null {
  const { instances } = indexProject(project);
  for (const id of ids) {
    const instance = instances.get(id);
    if (instance?.locked) return { reason: 'locked', id };
    if (!instance || !mounts(instance)) return { reason: 'external', id };
  }
  return null;
}

/**
 * Modules without a common place stand side by side, so that they can move as a block. Those of each row format have a
 * line of their own, in the order the case has its formats from the top.
 */
function sideBySide(project: Project, ids: readonly string[]): Formation {
  const { definitionOf } = indexProject(project),
    order = project.case.rows.map(row => row.format),
    format = (id: string) => formatOf(definitionOf(id) ?? { panelHeightMm: 0 }),
    lines = [...new Set(ids.map(format))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const ends = lines.map(() => 0);
  return new Map(
    ids.map(id => {
      const rows = lines.indexOf(format(id)),
        hp = ends[rows]!;
      ends[rows] = hp + (definitionOf(id)?.hp ?? 0);
      return [id, { rows, hp }];
    }),
  );
}

/** The project with a block that has no places of its own standing in rows of the hand, the leader at this HP. */
function linedUp(project: Project, { ids, leader, formation }: ModulesInHand, leaderHp: number): Project {
  const { placements } = indexProject(project);
  if (ids.length < 2 || (!formation && ids.every(id => placements.has(id)))) return project;
  const standing = formation ?? sideBySide(project, ids),
    depths = [...standing.values()].map(({ rows }) => rows),
    top = Math.min(...depths),
    from = standing.get(leader)!.hp;
  const rows = Array.from({ length: Math.max(...depths) - top + 1 }, (_, index) => ({
    ...project.case.rows[0]!,
    id: `${HAND_BANK}-${index}`,
    bankId: HAND_BANK,
    label: 'Hand',
  }));
  return {
    ...project,
    case: {
      ...project.case,
      rows: [...project.case.rows, ...rows],
      placements: [
        ...project.case.placements.filter(({ instanceId }) => !standing.has(instanceId)),
        ...[...standing].map(([instanceId, at]) => ({
          instanceId,
          rowId: rows[at.rows - top]!.id,
          xHp: leaderHp + at.hp - from,
        })),
      ],
    },
  };
}

/** How far every module in the hand is from the leader, in rows and HP. */
export function offsetsInHand(project: Project, hand: ModulesInHand): Formation {
  const lined = linedUp(project, hand, 0),
    { placements } = indexProject(lined),
    rowIndex = new Map(ladder(lined, hand.ids).map(({ id }, index) => [id, index])),
    from = placements.get(hand.leader);
  return new Map(
    hand.ids.map(id => {
      const own = placements.get(id);
      return [
        id,
        own && from
          ? { rows: rowIndex.get(own.rowId)! - rowIndex.get(from.rowId)!, hp: own.xHp - from.xHp }
          : { rows: 0, hp: 0 },
      ];
    }),
  );
}

/** The row that is too full even if everything in it moved together, or null. */
function lackingSpace(project: Project, hand: ModulesInHand, aim: Extract<Aim, { on: 'row' }>): string | null {
  const { definitionOf, rows } = indexProject(project),
    members = new Set(hand.ids);
  const width = (id: string) => definitionOf(id)?.hp ?? 0;
  const lined = linedUp(project, hand, aim.xHp);
  const { placements } = groupPlacement(lined, members, hand.leader, aim.rowId, aim.xHp);
  // Where one would stand in a row of another format, it is not the space that is lacking.
  const misfit = placements.some(({ instanceId, rowId }) => {
    const definition = definitionOf(instanceId);
    return definition && !takes(rows.get(rowId)!, definition);
  });
  if (misfit) return null;
  for (const { id, label, capacityHp } of rows.values()) {
    const wanted = placements
      .filter(({ rowId }) => rowId === id)
      .reduce((sum, { instanceId }) => sum + width(instanceId), 0);
    const others = project.case.placements
      .filter(({ rowId, instanceId }) => rowId === id && !members.has(instanceId))
      .reduce((sum, { instanceId }) => sum + width(instanceId), 0);
    if (wanted && wanted + others > capacityHp) return `${label} needs ${wanted + others - capacityHp} HP more`;
  }
  return null;
}

/** `project` is the one with the hand in it. */
export function planDrop(project: Project, hand: ModulesInHand, aim: Aim): DropPlan {
  const { instances, placements } = indexProject(project),
    plan = { aim, placements: [], displaced: [], error: null, changes: hand.turned };
  if (aim.on === 'nowhere') return { ...plan, error: 'Point at a row or at the desk' };
  if (aim.on === 'desk') {
    const parkable = hand.ids.every(id => ['owned', 'off-rack'].includes(instances.get(id)?.status ?? ''));
    return parkable
      ? { ...plan, changes: hand.turned || hand.added.length > 0 || hand.ids.some(id => placements.has(id)) }
      : { ...plan, error: 'A planned module cannot lie on the desk yet' };
  }
  const lined = linedUp(project, hand, aim.xHp),
    members = new Set(hand.ids),
    result = planPlacement(lined, members, hand.leader, aim.rowId, aim.xHp);
  if (result.error)
    return {
      ...plan,
      placements: groupPlacement(lined, members, hand.leader, aim.rowId, aim.xHp).placements,
      error: lackingSpace(project, hand, aim) ?? result.error,
    };
  const displaced = result.displacedIds.flatMap(id => {
    const from = placements.get(id),
      to = result.placements.find(item => item.instanceId === id);
    return from && to ? [{ id, from, to }] : [];
  });
  const own = result.placements.length ? result.placements : hand.ids.flatMap(id => placements.get(id) ?? []);
  return { ...plan, placements: own, displaced, changes: hand.turned || result.placements.length > 0 };
}

/** Puts the modules down as planned, as one change. */
export function putDown(project: Project, hand: ModulesInHand, plan: DropPlan): Project {
  if (plan.error || !plan.changes) return project;
  const held = withHandModules(project, hand);
  if (plan.aim.on === 'desk') return hand.added.length ? held : parkModules(held, hand.ids);
  const { made, placements } = takenUp(held.case, projectWithHand(project, hand).case, plan.placements),
    moved = new Map(placements.map(item => [item.instanceId, item]));
  return {
    ...held,
    instances: held.instances.map(item =>
      moved.has(item.id) && item.status === 'off-rack' ? { ...item, status: 'owned' as const } : item,
    ),
    case: {
      ...made,
      placements: [...made.placements.filter(({ instanceId }) => !moved.has(instanceId)), ...moved.values()],
    },
  };
}

/** A stretch of a row. */
export type RowStretch = { rowId: string; xHp: number; hp: number };

/** Every place where the leader could go without anything else having to move, row by row from the left. */
export function fittingPlaces(project: Project, hand: ModulesInHand): Placement[] {
  const lined = linedUp(project, hand, 0),
    members = new Set(hand.ids),
    places: Placement[] = [];
  for (const row of project.case.rows)
    for (let xHp = 0; xHp < row.capacityHp; xHp += 1) {
      if (!groupPlacement(lined, members, hand.leader, row.id, xHp).error)
        places.push({ instanceId: hand.leader, rowId: row.id, xHp });
    }
  return places;
}

/** What the block covers in any of these places, joined where the stretches touch. */
export function stretchesOf(project: Project, hand: ModulesInHand, places: readonly Placement[]): RowStretch[] {
  const { definitionOf } = indexProject(project),
    members = new Set(hand.ids),
    covered = new Map<string, Set<number>>();
  const lined = linedUp(project, hand, 0),
    width = (id: string) => definitionOf(id)?.hp ?? 0;
  for (const place of places)
    for (const { instanceId, rowId, xHp } of groupPlacement(lined, members, hand.leader, place.rowId, place.xHp)
      .placements) {
      const cells = covered.get(rowId) ?? new Set<number>();
      for (let hp = xHp; hp < xHp + width(instanceId); hp += 1) cells.add(hp);
      covered.set(rowId, cells);
    }
  return [...covered].flatMap(([rowId, cells]) => {
    const stretches: RowStretch[] = [];
    for (const hp of [...cells].sort((a, b) => a - b)) {
      const last = stretches.at(-1);
      if (last && last.xHp + last.hp === hp) last.hp += 1;
      else stretches.push({ rowId, xHp: hp, hp: 1 });
    }
    return stretches;
  });
}
