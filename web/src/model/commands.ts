import type { Connection, Definition, Endpoint, Instance, Project } from '../generated/contracts';
import { equalEndpoints, indexProject } from './projectIndex.ts';
import { panelChoices, panelKept, panelOf } from './moduleLook.ts';

export const PALETTE = ['#75e1ba', '#fd985f', '#83bbff', '#e7bb68', '#c6a3fb', '#fa82a2', '#7fd8e8'];

export function canRotateInstance(instance: Instance | undefined): boolean {
  return Boolean(instance && !instance.locked && (instance.status === 'owned' || instance.status === 'off-rack'));
}

/** The project holding these modules too, such as ones from the library that are about to stand in it. */
export function withDefinitions(project: Project, definitions: readonly Definition[]): Project {
  const held = new Set(project.definitions.map(({ id }) => id)),
    missing = definitions.filter(({ id }) => !held.has(id));
  return missing.length ? { ...project, definitions: [...project.definitions, ...missing] } : project;
}

export function addOffRackInstance(project: Project, definitionId: string, instanceId: string): Project {
  if (
    !instanceId ||
    project.instances.some(instance => instance.id === instanceId) ||
    project.definitions.some(definition => definition.id === instanceId) ||
    !project.definitions.some(definition => definition.id === definitionId)
  )
    return project;
  const instance: Instance = { id: instanceId, definitionId, status: 'off-rack', values: {} };
  return { ...project, instances: [...project.instances, instance] };
}

export function rotateModule(project: Project, instanceId: string): Project {
  const instance = project.instances.find(item => item.id === instanceId);
  if (!canRotateInstance(instance)) return project;
  return {
    ...project,
    instances: project.instances.map(item =>
      item.id === instanceId ? { ...item, rotationDeg: item.rotationDeg === 180 ? 0 : 180 } : item,
    ),
  };
}

/** Puts this faceplate on those of the named modules that have it to choose. */
export function choosePanel(project: Project, instanceIds: readonly string[], variant: string): Project {
  const { instances } = indexProject(project),
    kept = new Map<string, string | undefined>();
  const definitions = new Map(project.definitions.map(definition => [definition.id, definition]));
  for (const id of instanceIds) {
    const instance = instances.get(id),
      definition = instance && definitions.get(instance.definitionId);
    if (!definition || !panelChoices(definition).some(choice => choice.id === variant)) continue;
    if (panelOf(definition, instance.variant)?.id !== variant) kept.set(id, panelKept(definition, variant));
  }
  return kept.size
    ? {
        ...project,
        instances: project.instances.map(instance =>
          kept.has(instance.id) ? { ...instance, variant: kept.get(instance.id) } : instance,
        ),
      }
    : project;
}

export function endpointInfo(project: Project, endpoint: Endpoint) {
  const definition = indexProject(project).definitionOf(endpoint.instanceId);
  const port = definition?.ports.find(item => item.id === endpoint.portId);
  return { definition, port, text: `${definition?.model ?? endpoint.instanceId} / ${port?.label ?? endpoint.portId}` };
}

/** What a jack's signal stands for: pitch is a CV, and triggers and clocks are gates. */
const signalFamilies = (signal: string) =>
  signal
    .toLowerCase()
    .split('/')
    .map(part =>
      part
        .trim()
        .replace('pitch cv', 'cv')
        .replace(/^(trigger|clock)$/, 'gate'),
    );

/** What deserves a second look before patching a cable physically, or null. */
export function unusualCable(project: Project, { from, to }: Pick<Connection, 'from' | 'to'>): string | null {
  const source = endpointInfo(project, from).port,
    target = endpointInfo(project, to).port;
  if (source?.direction === 'out' && target?.direction === 'out') return 'unusual: both jacks are outputs';
  if (source?.direction === 'in' && target?.direction === 'in') return 'unusual: both jacks are inputs';
  if (source?.direction === 'in' || target?.direction === 'out') return 'check the jack directions';
  if (!source?.signal || !target?.signal) return null;
  const taken = signalFamilies(target.signal);
  return signalFamilies(source.signal).some(kind => taken.includes(kind))
    ? null
    : `check levels: ${source.signal} → ${target.signal}`;
}

/** The colour the next new cable gets. */
const nextCableColor = ({ patch: { connections } }: Project): string => PALETTE[connections.length % PALETTE.length]!;

/** Connects two jacks. Both plugs go on top of whatever is in those jacks already. */
export function addCable(
  project: Project,
  first: Endpoint,
  second: Endpoint,
  color = nextCableColor(project),
): Project {
  const { port: a } = endpointInfo(project, first);
  const { port: b } = endpointInfo(project, second);
  if (!a || !b || equalEndpoints(first, second)) throw new Error('Choose two different jacks.');
  const cables = project.patch.connections;
  if (
    cables.some(
      item =>
        (equalEndpoints(item.from, first) && equalEndpoints(item.to, second)) ||
        (equalEndpoints(item.to, first) && equalEndpoints(item.from, second)),
    )
  )
    throw new Error('These jacks already have a cable.');
  const reverse = a.direction === 'in' || (b.direction === 'out' && a.direction !== 'out');
  const [from, to] = reverse ? [second, first] : [first, second];
  const cable: Connection = { id: 'cable-' + crypto.randomUUID(), from, to, color };
  return { ...project, patch: { ...project.patch, connections: [...cables, cable] } };
}

/**
 * Moves a cable just far enough back in the project that its plug is the topmost at this jack. The order at a jack is
 * the order in the project, so this leaves all other stacks as they are wherever it can.
 */
function withPlugOnTop(connections: readonly Connection[], cable: Connection, side: 'from' | 'to'): Connection[] {
  const at = connections.findIndex(({ id }) => id === cable.id),
    plugged = (item: Connection) => equalEndpoints(item.from, cable[side]) || equalEndpoints(item.to, cable[side]);
  const others = connections.filter(({ id }) => id !== cable.id),
    last = others.reduce((found, item, index) => (plugged(item) ? index : found), -1);
  others.splice(Math.max(at, last + 1), 0, cable);
  return others;
}

/** Moves one end of a cable to another jack. The cable keeps its colour, its note and its tags. */
export function repatchCable(project: Project, id: string, side: 'from' | 'to', endpoint: Endpoint): Project {
  const cable = project.patch.connections.find(item => item.id === id);
  const { port } = endpointInfo(project, endpoint);
  if (!cable || !port) throw new Error('Choose another jack for this end of the cable.');
  if (equalEndpoints(cable[side], endpoint)) return project;
  const other = cable[side === 'from' ? 'to' : 'from'];
  if (equalEndpoints(other, endpoint)) throw new Error('A cable must connect two different jacks.');
  if (
    project.patch.connections.some(
      item =>
        item.id !== id &&
        ((equalEndpoints(item.from, endpoint) && equalEndpoints(item.to, other)) ||
          (equalEndpoints(item.to, endpoint) && equalEndpoints(item.from, other))),
    )
  ) {
    throw new Error('These jacks already have a cable.');
  }
  return {
    ...project,
    patch: {
      ...project.patch,
      connections: withPlugOnTop(project.patch.connections, { ...cable, [side]: endpoint }, side),
    },
  };
}

export function removeCables(project: Project, ids: readonly string[]): Project {
  const gone = new Set(ids),
    connections = project.patch.connections.filter(item => !gone.has(item.id));
  if (connections.length === project.patch.connections.length) return project;
  return {
    ...project,
    patch: {
      connections,
      paths: project.patch.paths.map(path =>
        path.connectionIds.some(id => gone.has(id))
          ? { ...path, connectionIds: path.connectionIds.filter(cable => !gone.has(cable)) }
          : path,
      ),
    },
  };
}

/** Applies a change to some of the items. Gives back the same list if none became another one, so that nothing is saved. */
export function changeSome<Item extends { id: string }>(
  items: Item[],
  ids: readonly string[],
  change: (item: Item) => Item,
): Item[] {
  const next = items.map(item => (ids.includes(item.id) ? change(item) : item));
  return next.every((item, index) => item === items[index]) ? items : next;
}

function changeCables(project: Project, ids: readonly string[], change: (cable: Connection) => Connection): Project {
  const connections = changeSome(project.patch.connections, ids, change);
  return connections === project.patch.connections ? project : { ...project, patch: { ...project.patch, connections } };
}

export const recolorCables = (project: Project, ids: readonly string[], color: string): Project =>
  changeCables(project, ids, cable => (cable.color === color ? cable : { ...cable, color }));

export const annotateCable = (project: Project, id: string, annotation: string): Project =>
  changeCables(project, [id], cable => {
    if ((cable.annotation ?? '') === annotation) return cable;
    const { annotation: _, ...bare } = cable;
    return annotation ? { ...bare, annotation } : bare;
  });

function changeInstances(project: Project, ids: readonly string[], change: (instance: Instance) => Instance): Project {
  const instances = changeSome(project.instances, ids, change);
  return instances === project.instances ? project : { ...project, instances };
}

const namedInstances = (project: Project, ids: readonly string[]) =>
  project.instances.filter(({ id }) => ids.includes(id));

export function rotateModules(project: Project, ids: readonly string[]): Project {
  if (!namedInstances(project, ids).every(canRotateInstance))
    throw new Error('Only unlocked modules in the rack or on the desk can be rotated.');
  return ids.reduce(rotateModule, project);
}

export const lockModules = (project: Project, ids: readonly string[], locked: boolean): Project =>
  changeInstances(project, ids, item => (!!item.locked === locked ? item : { ...item, locked }));

/** Takes modules out of the rack. Desk gear lies in project order, so they go last and nothing already there has to move. */
export function parkModules(project: Project, ids: readonly string[]): Project {
  const parked = namedInstances(project, ids);
  if (
    parked.every(item => item.status === 'off-rack') &&
    !project.case.placements.some(item => ids.includes(item.instanceId))
  )
    return project;
  if (parked.some(item => item.locked)) throw new Error('Unlock the module before moving it to the desk.');
  if (parked.some(item => item.status !== 'owned' && item.status !== 'off-rack'))
    throw new Error('Only owned modules can be moved to the desk.');
  return {
    ...project,
    instances: [
      ...project.instances.filter(item => !parked.includes(item)),
      ...parked.map(item => (item.status === 'owned' ? { ...item, status: 'off-rack' as const } : item)),
    ],
    case: { ...project.case, placements: project.case.placements.filter(item => !ids.includes(item.instanceId)) },
  };
}

/** Removes a module that is not in the rack, together with its cables. */
export function removeModule(project: Project, id: string): Project {
  if (!project.instances.some(item => item.id === id)) return project;
  if (project.case.placements.some(item => item.instanceId === id))
    throw new Error('Move the module to the desk before removing it.');
  const cables = project.patch.connections.filter(({ from, to }) => from.instanceId === id || to.instanceId === id);
  const unpatched = removeCables(
    project,
    cables.map(({ id }) => id),
  );
  return { ...unpatched, instances: unpatched.instances.filter(item => item.id !== id) };
}

export const noteModule = (project: Project, id: string, notes: string): Project =>
  changeInstances(project, [id], item => {
    if ((item.notes ?? '') === notes) return item;
    const { notes: _, ...bare } = item;
    return notes ? { ...bare, notes } : bare;
  });

export const forgetSetting = (project: Project, id: string, key: string): Project =>
  changeInstances(project, [id], item => {
    if (item.settings?.[key] === undefined) return item;
    const { [key]: _, ...settings } = item.settings;
    return { ...item, settings };
  });

/** Saves the position of a control, or forgets it when there is no value. */
export function setControlValue(
  project: Project,
  id: string,
  controlId: string,
  value: string | number | boolean | undefined,
): Project {
  return changeInstances(project, [id], item => {
    if (item.values[controlId] === value) return item;
    const { [controlId]: _, ...others } = item.values;
    return { ...item, values: value === undefined ? others : { ...others, [controlId]: value } };
  });
}
