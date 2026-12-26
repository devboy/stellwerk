import type { Connection, Endpoint, Instance, Project } from '../../generated/contracts.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { namesOnCable } from '../../model/tags.ts';
import { cableKey, compareRacks, type ModuleChange } from './compareRacks.ts';
import { createPlaces, type Places } from './places.ts';
import { isReal } from '../../model/placement.ts';

export type StepEnd = {
  jack: Endpoint;
  module: string;
  name: string;
  place: string;
  /** What the jack is, where that is known. */ role: 'output' | 'input' | null;
};

/** One thing to do by hand at the real rack. */
export type Step = {
  /** What is true in the real rack once it is done. The same thing keeps its key, so progress survives every other change. */
  key: string;
  kind: 'unplug' | 'take-out' | 'put-in' | 'turn' | 'reface' | 'plug' | 'set';
  title: string;
  detail?: string;
  note?: string;
  color?: string;
  tags?: readonly string[];
  ends?: readonly [StepEnd, StepEnd];
  setting?: { module: string; name: string; value: string };
  cableId?: string;
  controlId?: string;
  /** The modules it happens at. */
  instanceIds: readonly string[];
  /** Whether the old or the new state shows where it happens. */
  seenIn: 'before' | 'after';
};

const VERBS = { plug: 'Plug in', unplug: 'Unplug' } as const;

function cableStep(kind: keyof typeof VERBS, cable: Connection, places: Places, project: Project): Step {
  const end = (jack: Endpoint): StepEnd => ({
    jack,
    module: places.module(jack.instanceId),
    name: places.jack(jack),
    place: places.of(jack.instanceId),
    role: places.role(jack),
  });
  // Signals are read from the output to the input, whichever end was plugged in first.
  const drawn = [end(cable.from), end(cable.to)] as const,
    ends =
      (drawn[0].role === 'input' && drawn[1].role !== 'input') ||
      (drawn[1].role === 'output' && drawn[0].role !== 'output')
        ? ([drawn[1], drawn[0]] as const)
        : drawn;
  return {
    key: `${kind}:${cableKey(cable)}`,
    kind,
    ends,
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
function byTag({ patch: { connections, paths } }: Project): Connection[] {
  const cables = new Map(connections.map(cable => [cable.id, cable])),
    order = new Set([...paths.flatMap(({ connectionIds }) => connectionIds), ...cables.keys()]);
  return [...order].flatMap(id => cables.get(id) ?? []);
}

/** Settings that aren't controls have only a key: `ch1OutputMaximumV: 5` reads "Ch 1 output maximum", "5 V". */
function spelledOut(key: string, value: string | number | boolean): [name: string, value: string] {
  const inVolts = typeof value === 'number' && /[a-z]V$/.test(key);
  const words = (inVolts ? key.slice(0, -1) : key)
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/([0-9])([A-Za-z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(' ')
    .map(word => (word === 'cv' ? 'CV' : /^[A-Z]+$/.test(word) ? word : word.toLowerCase()))
    .join(' ');
  return [words.charAt(0).toUpperCase() + words.slice(1), inVolts ? `${value} V` : spoken(value)];
}
const spoken = (value: string | number | boolean) =>
  typeof value === 'boolean' ? (value ? 'on' : 'off') : String(value);

const toSet = (module: string, name: string, value: string) => ({
  title: `Set ${module} ${name} to ${value}`,
  setting: { module, name, value },
});

function settingSteps(project: Project, places: Places): Step[] {
  const { definitionOf } = indexProject(project);
  const at = ({ id }: Instance) =>
    ({ kind: 'set', detail: places.of(id), instanceIds: [id], seenIn: 'after' }) as const;
  return project.instances.filter(isReal).flatMap(instance => [
    ...Object.entries(instance.values).map(([controlId, value]): Step => ({
      ...at(instance),
      controlId,
      key: `set:${instance.id}.${controlId}=${value}`,
      ...toSet(
        places.module(instance.id),
        definitionOf(instance.id)?.controls.find(({ id }) => id === controlId)?.label ?? controlId,
        spoken(value),
      ),
    })),
    ...Object.entries(instance.settings ?? {}).map(([name, value]): Step => ({
      ...at(instance),
      key: `set:${instance.id}:${name}=${value}`,
      ...toSet(places.module(instance.id), ...spelledOut(name, value)),
    })),
  ]);
}

/** Every cable of the patch, then every control with a noted position. */
export function patchSteps(project: Project): Step[] {
  const places = createPlaces(project);
  return [...byTag(project).map(cable => cableStep('plug', cable, places, project)), ...settingSteps(project, places)];
}

/**
 * How to turn one rack into the other by hand. Everything that is in the way comes out first, so that no module ever has
 * to go where another one still is. Cables at a module that moves come off, even if they go back into the same jacks.
 */
export function rebuildSteps(before: Project, after: Project): Step[] {
  const { modules, cables, controls } = compareRacks(before, after),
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
    ...controls
      .filter(control => control.after !== undefined)
      .map((control): Step => ({
        key: `set:${control.instanceId}.${control.controlId}=${control.after}`,
        kind: 'set',
        ...toSet(control.module, control.label, spoken(control.after!)),
        detail: is.of(control.instanceId),
        controlId: control.controlId,
        instanceIds: [control.instanceId],
        seenIn: 'after',
      })),
  ];
}
