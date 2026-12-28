import type { Connection, Endpoint, Project } from '../../generated/contracts.ts';
import { indexProject } from '../../model/projectIndex.ts';
import type { Patched, Placed } from '../../model/patched.ts';
import { namesOnCable } from '../../model/tags.ts';
import { cableKey, compareRacks, type ModuleChange } from './compareRacks.ts';
import { createPlaces, inReadingOrder, type Places } from './places.ts';
import { connectionWords } from '../../model/commands.ts';
import { cableJoint } from '../../model/leads.ts';

export type StepEnd = {
  jack: Endpoint;
  module: string;
  name: string;
  place: string;
  /** What the jack is, where that is known. */ role: 'output' | 'input' | null;
  /** A bare pin and no jack. */ pin: boolean;
};

/** One thing to do by hand at the real rack. */
export type Step = {
  /** What is true in the real rack once it is done. The same thing keeps its key, so progress survives every other change. */
  key: string;
  kind: 'unplug' | 'take-out' | 'put-in' | 'turn' | 'reface' | 'plug';
  title: string;
  detail?: string;
  note?: string;
  color?: string;
  tags?: readonly string[];
  ends?: readonly [StepEnd, StepEnd];
  cableId?: string;
  /** What plugs into the two jacks, where that is worth saying. */
  plugs?: string;
  /** Between the names of the two ends: an arrow, or a dash for a plain connection of two pins. */
  joint?: '→' | '–';
  /** The modules it happens at. */
  instanceIds: readonly string[];
  /** Whether the old or the new state shows where it happens. */
  seenIn: 'before' | 'after';
};

const VERBS = { plug: 'Plug in', unplug: 'Unplug' } as const;

function cableStep(
  kind: keyof typeof VERBS,
  cable: Connection,
  places: Places,
  project: Patched,
  rackOf: (instanceId: string) => string | undefined = () => undefined,
): Step {
  const end = (jack: Endpoint): StepEnd => ({
    jack,
    module: places.module(jack.instanceId),
    name: places.jack(jack),
    place: rackOf(jack.instanceId) ?? places.of(jack.instanceId),
    role: places.role(jack),
    pin: places.pin(jack),
  });
  const [first, second] = inReadingOrder(places, cable),
    ends = [end(first), end(second)] as const;
  return {
    key: `${kind}:${cableKey(cable)}`,
    kind,
    ends,
    plugs: connectionWords(project, cable) ?? undefined,
    joint: cableJoint(project, cable),
    cableId: cable.id,
    color: cable.color,
    note: cable.annotation,
    seenIn: kind === 'plug' ? 'after' : 'before',
    title: `${VERBS[kind]} ${ends[0].module} ${ends[0].name} to ${ends[1].module} ${ends[1].name}`,
    tags: namesOnCable(project, cable.id),
    instanceIds: [...new Set([cable.from.instanceId, cable.to.instanceId])],
  };
}

/** The cables of one tag follow each other, in the order of the tags. Cables without one come last. */
function byTag({ patch: { connections, paths } }: Patched): Connection[] {
  const cables = new Map(connections.map(cable => [cable.id, cable])),
    order = new Set([...paths.flatMap(({ connectionIds }) => connectionIds), ...cables.keys()]);
  return [...order].flatMap(id => cables.get(id) ?? []);
}

/**
 * Every cable of the patch, which on a desk is every cable on it; `rackOf` names the rack of a module that stands in
 * another one. How knobs stand is noted on the modules and is no step of its own.
 */
export function patchSteps(project: Placed, rackOf?: (instanceId: string) => string | undefined): Step[] {
  const places = createPlaces(project);
  return byTag(project).map(cable => cableStep('plug', cable, places, project, rackOf));
}

/**
 * How to turn one rack into the other by hand. Everything that is in the way comes out first, so that no module ever has
 * to go where another one still is. Cables at a module that moves come off, even if they go back into the same jacks.
 */
export function rebuildSteps(before: Project, after: Project): Step[] {
  const { modules, cables } = compareRacks(before, after),
    was = createPlaces(before),
    is = createPlaces(after);
  const handled = new Set(modules.filter(({ from }) => from).map(({ instanceId }) => instanceId));
  const touched = ({ from, to }: Connection) => handled.has(from.instanceId) || handled.has(to.instanceId);
  const changed = new Set(
    cables.filter(({ kind }) => kind !== 'recoloured').flatMap(({ before: old, after: now }) => [old, now]),
  );
  const unplug = byTag(before).filter(cable => changed.has(cable) || touched(cable)),
    pulled = new Set(unplug.map(cableKey));
  const plug = byTag(after).filter(cable => changed.has(cable) || pulled.has(cableKey(cable)));

  const rowOrder = new Map([...after.case.rows, ...before.case.rows].reverse().map(({ id }, index) => [id, -index]));
  const inOrder = (side: 'from' | 'to') =>
    modules
      .filter(change => change[side])
      .sort((a, b) => rowOrder.get(a[side]!.rowId)! - rowOrder.get(b[side]!.rowId)! || a[side]!.xHp - b[side]!.xHp);
  const step = (
    kind: Step['kind'],
    { instanceId, name }: ModuleChange,
    title: string,
    key: string,
    detail?: string,
  ): Step => ({
    key,
    kind,
    title: title.replace('%', () => name),
    detail,
    instanceIds: [instanceId],
    seenIn: kind === 'take-out' ? 'before' : 'after',
  });
  const width = (id: string) => `${is.hp(id) || was.hp(id)} HP wide`;
  const turned = (id: string) => (after.instances.find(item => item.id === id)?.rotationDeg ?? 0) === 180;

  return [
    ...unplug.map(cable => cableStep('unplug', cable, was, before)),
    ...inOrder('from')
      .filter(({ kind }) => kind === 'removed' || kind === 'moved')
      .map(change =>
        step(
          'take-out',
          change,
          `Take % out of ${was.at(change.from!)}`,
          `out:${change.instanceId}@${change.from!.rowId}:${change.from!.xHp}`,
          change.to
            ? `It goes to ${is.at(change.to)}`
            : after.instances.some(({ id }) => id === change.instanceId)
              ? 'It goes on the desk'
              : 'It is not needed any more',
        ),
      ),
    ...inOrder('to')
      .filter(({ kind }) => kind === 'added' || kind === 'moved')
      .map(change =>
        step(
          'put-in',
          change,
          `Put % into ${is.at(change.to!)}`,
          `in:${change.instanceId}@${change.to!.rowId}:${change.to!.xHp}`,
          `${width(change.instanceId)}${turned(change.instanceId) ? ', upside down' : ''}`,
        ),
      ),
    ...modules
      .filter(({ kind }) => kind === 'turned')
      .map(change =>
        step(
          'turn',
          change,
          'Turn % by 180°',
          `turn:${change.instanceId}=${turned(change.instanceId)}`,
          is.of(change.instanceId),
        ),
      ),
    ...modules
      .filter(({ kind }) => kind === 'refaced')
      .map(change =>
        step(
          'reface',
          change,
          `Put the ${indexProject(after).definitionOf(change.instanceId)!.variant} panel on %`,
          `panel:${change.instanceId}=${indexProject(after).definitionOf(change.instanceId)!.variant}`,
          is.of(change.instanceId),
        ),
      ),
    ...plug.map(cable => cableStep('plug', cable, is, after)),
  ];
}
