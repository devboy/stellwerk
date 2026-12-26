import type { Connection, Control, Endpoint, Placement, Project } from '../../generated/contracts.ts';
import { positionWords, type Position } from '../../model/knobPosition.ts';
import { controlDisplayLabel } from '../../model/libraryDraft.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { compareCases, type CaseChange } from './compareCases.ts';
import { createPlaces, inReadingOrder, type Places } from './places.ts';
import { isReal } from '../../model/placement.ts';
import { cableWords } from '../../model/names.ts';

export type ModuleChange = {
  kind: 'added' | 'removed' | 'moved' | 'turned' | 'refaced';
  instanceId: string;
  name: string;
  /** Null for on the desk, or not there at all. */
  from: Placement | null;
  to: Placement | null;
};
export type CableChange = {
  kind: 'added' | 'removed' | 'moved' | 'recoloured';
  id: string;
  name: string;
  before?: Connection;
  after?: Connection;
};
export type ControlChange = {
  instanceId: string;
  controlId: string;
  module: string;
  label: string;
  /** As a musician says where it stands, such as "half past 2". */
  before: string;
  after: string;
};

/** What is physically different between two states of the rack. Names and notes don't count. */
export type RackComparison = {
  modules: readonly ModuleChange[];
  cables: readonly CableChange[];
  controls: readonly ControlChange[];
  enclosure: readonly CaseChange[];
};

/**
 * Whether no module and no cable has to be handled to get from one to the other, so that there are no steps to lead
 * through. How knobs stand and what colour a cable has is no work of its own.
 */
export const isBuiltAlike = ({ modules, cables }: RackComparison) =>
  !modules.length && cables.every(({ kind }) => kind === 'recoloured');
export const isSame = ({ modules, cables, controls, enclosure }: RackComparison) =>
  !modules.length && !cables.length && !controls.length && !enclosure.length;

const jackKey = ({ instanceId, portId }: Endpoint) => `${instanceId}.${portId}`;
/** The same two jacks make the same cable, whichever end is called the first. */
export const cableKey = ({ from, to }: Pick<Connection, 'from' | 'to'>) =>
  [jackKey(from), jackKey(to)].sort().join('>');

function compareModules(before: Project, after: Project, was: Places, is: Places): ModuleChange[] {
  const old = indexProject(before),
    now = indexProject(after);
  const ids = [...new Set([...before.instances, ...after.instances].filter(isReal).map(({ id }) => id))];
  return ids.flatMap((instanceId): ModuleChange[] => {
    const from = old.placements.get(instanceId) ?? null,
      to = now.placements.get(instanceId) ?? null,
      there = old.instances.get(instanceId),
      here = now.instances.get(instanceId);
    const change = (kind: ModuleChange['kind']) => [
      { kind, instanceId, name: (here ? is : was).module(instanceId), from, to },
    ];
    if (!there || (!from && to)) return change('added');
    if (!here || (from && !to)) return change('removed');
    if (from && to && (from.rowId !== to.rowId || from.xHp !== to.xHp)) return change('moved');
    if (from && (there.rotationDeg ?? 0) !== (here.rotationDeg ?? 0)) return change('turned');
    return from && there.variant !== here.variant && old.drawn(there)?.variant !== now.drawn(here)?.variant
      ? change('refaced')
      : [];
  });
}

function compareCables(before: Project, after: Project, was: Places, is: Places): CableChange[] {
  const plugged = new Map(before.patch.connections.map(cable => [cableKey(cable), cable])),
    changes: CableChange[] = [],
    fresh: Connection[] = [];
  const named = (places: Places, cable: Connection) => {
    const [from, to] = inReadingOrder(places, cable);
    return cableWords(places, { from, to });
  };
  for (const cable of after.patch.connections) {
    const same = plugged.get(cableKey(cable));
    if (!same) {
      fresh.push(cable);
      continue;
    }
    plugged.delete(cableKey(cable));
    if (same.color !== cable.color)
      changes.push({ kind: 'recoloured', id: cable.id, name: named(is, cable), before: same, after: cable });
  }
  const pulled = new Map([...plugged.values()].map(cable => [cable.id, cable]));
  for (const cable of fresh) {
    const old = pulled.get(cable.id);
    pulled.delete(cable.id);
    changes.push({
      kind: old ? 'moved' : 'added',
      id: cable.id,
      name: named(is, cable),
      before: old,
      after: cable,
    });
  }
  return [
    ...changes,
    ...[...pulled.values()].map((cable): CableChange => ({
      kind: 'removed',
      id: cable.id,
      name: named(was, cable),
      before: cable,
    })),
  ];
}

const said = (control: Control, value: Position | undefined) =>
  value === undefined ? 'not noted' : positionWords(control, value);

/** The knobs and switches that are said to stand differently, in the order of their panel. What has no position is left out. */
function compareControls(before: Project, after: Project, is: Places): ControlChange[] {
  const old = indexProject(before),
    now = indexProject(after);
  return after.instances.flatMap(({ id: instanceId, values }) => {
    const known = old.instances.get(instanceId)?.values ?? {},
      controls = now.definitionOf(instanceId)?.controls ?? [];
    return controls.flatMap(control => {
      const was = said(control, known[control.id]),
        stands = said(control, values[control.id]);
      return was === null || stands === null || was === stands
        ? []
        : [
            {
              instanceId,
              controlId: control.id,
              module: is.module(instanceId),
              label: controlDisplayLabel(controls, control),
              before: was,
              after: stands,
            },
          ];
    });
  });
}

export function compareRacks(before: Project, after: Project): RackComparison {
  if (before === after) return { modules: [], cables: [], controls: [], enclosure: [] };
  const was = createPlaces(before),
    is = createPlaces(after);
  return {
    modules: compareModules(before, after, was, is),
    cables: compareCables(before, after, was, is),
    controls: compareControls(before, after, is),
    enclosure: compareCases(before, after),
  };
}
