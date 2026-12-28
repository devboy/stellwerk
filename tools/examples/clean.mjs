// What makes an example of somebody's own racks and the desk they stand on: what is only theirs stays behind, and
// everything is named after what it is. Nothing here reads or writes a file.

/** The rack that every example has goes by this id, as the current rack of everybody does. */
const CURRENT = 'rack';
/** The desk of an example goes by this id, as the desk of everybody's first rack does. */
const DESK = 'on-rack';

const slug = text =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Gives each thing the name of its kind, and a number where there are several of a kind. */
function named(things, kindOf, before = '') {
  const count = new Map(),
    seen = new Map(),
    names = new Map();
  for (const thing of things) count.set(kindOf(thing), (count.get(kindOf(thing)) ?? 0) + 1);
  for (const thing of things) {
    const kind = kindOf(thing),
      number = (seen.get(kind) ?? 0) + 1;
    seen.set(kind, number);
    names.set(thing.id, `${before}${kind}${count.get(kind) > 1 ? `-${number}` : ''}`);
  }
  return names;
}

/** An end of a cable keeps its jack, whatever else was kept with it. */
const jackOf = (names, { instanceId, portId }) => ({ instanceId: names.get(instanceId), portId });

/**
 * The case as it is, in the words the example already has for the same one. A new case loses what its owner noted of it
 * and has to be described by hand.
 */
function cleanCase({ banks, rows, body, name, specification, limits }, placements, known) {
  const same = known && JSON.stringify([known.banks, known.rows]) === JSON.stringify([banks, rows]);
  const maker = specification && `${specification.manufacturer} ${specification.model}`;
  return {
    ...(body && { body }),
    name: same ? known.name : (maker ?? name),
    banks,
    rows,
    sourceNotes: [],
    geometryConfidence: same ? known.geometryConfidence : 'unmeasured',
    ...(specification && { specification }),
    ...(limits && { limits }),
    placements,
  };
}

/**
 * The rack with cables it does not have, each as `<module>.<jack>,<module>.<jack>,<colour>`. They go the way of the
 * others from here on, so both ends have to be modules of its case.
 */
export function withCables(project, cables) {
  const inCase = new Set(project.case.placements.map(({ instanceId }) => instanceId));
  const added = cables.map((text, index) => {
    const [from, to, color] = text.split(',').map((part, at) => {
      if (at > 1) return part;
      const [instanceId, portId] = part.split('.');
      if (!inCase.has(instanceId)) throw new Error(`No module in the case for the cable ${text}: ${instanceId}`);
      return { instanceId, portId };
    });
    return { id: `added-${index + 1}`, from, to, ...(color && { color }) };
  });
  return { ...project, patch: { ...project.patch, connections: [...project.patch.connections, ...added] } };
}

/**
 * One rack for an example. `short` stands before the id of everything in it, so that no two racks of a desk share one.
 * Gives the names its modules had before, for the cables of the desk.
 */
export function cleanRack(project, { short, name, known, library, instead = new Map() }) {
  const moduleOf = id => library.get(instead.get(id) ?? id);
  const row = new Map(project.case.rows.map(({ id }, index) => [id, index])),
    at = new Map(project.case.placements.map(place => [place.instanceId, place]));
  const before = (a, b) => row.get(a.rowId) - row.get(b.rowId) || a.xHp - b.xHp;
  // A module that lies beside the case is left over from something else.
  const inCase = project.instances
    .filter(({ id }) => at.has(id))
    .sort((a, b) => before(at.get(a.id), at.get(b.id)))
    .map(instance => ({ ...instance, definitionId: instead.get(instance.definitionId) ?? instance.definitionId }));
  const names = named(inCase, ({ definitionId }) => slug(definitionId.split('/')[1]), `${short}-`);
  const instances = inCase.map(({ id, definitionId, variant, values = {}, rotationDeg }) => {
    // Said outright, so that another default some day does not change what stands here.
    const face = variant || moduleOf(definitionId)?.defaultVariant;
    return {
      id: names.get(id),
      definitionId,
      ...(face && { variant: face }),
      status: 'owned',
      values,
      ...(rotationDeg && { rotationDeg }),
    };
  });
  const placements = inCase.map(({ id }) => {
    const { rowId, xHp } = at.get(id);
    return { instanceId: names.get(id), rowId, xHp };
  });

  const cables = project.patch.connections.filter(({ from, to }) => at.has(from.instanceId) && at.has(to.instanceId)),
    cable = new Map(cables.map(({ id }, index) => [id, `${short}-cable-${index + 1}`]));
  const tags = project.patch.paths.map(({ label, color, connectionIds }) => ({
    id: `${short}-tag-${slug(label)}`,
    label,
    annotation: '',
    ...(color && { color }),
    connectionIds: connectionIds.filter(id => cable.has(id)).map(id => cable.get(id)),
  }));
  // Every cable of an example has a tag. One that has none yet is called after what it carries.
  const tagged = new Set(tags.flatMap(tag => tag.connectionIds)),
    kind = new Map(inCase.map(({ id, definitionId }) => [id, definitionId]));
  for (const { id, from, color } of cables) {
    if (tagged.has(cable.get(id))) continue;
    const label = moduleOf(kind.get(from.instanceId))?.ports.find(port => port.id === from.portId)?.signal ?? 'Other';
    let tag = tags.find(other => other.label === label);
    if (!tag) {
      tag = { id: `${short}-tag-${slug(label)}`, label, annotation: '', ...(color && { color }), connectionIds: [] };
      tags.push(tag);
    }
    tag.connectionIds.push(cable.get(id));
  }

  return {
    names,
    rack: {
      format: 1,
      name,
      modules: [],
      instances,
      case: cleanCase(project.case, placements, known?.case),
      patch: {
        connections: cables.map(({ id, from, to, color }) => ({
          id: cable.get(id),
          from: jackOf(names, from),
          to: jackOf(names, to),
          ...(color && { color }),
        })),
        paths: tags.filter(tag => tag.connectionIds.length),
      },
    },
  };
}

/**
 * The desk with its racks under their new ids. `racks` says for each rack its new id and what its modules are called now.
 * The tags of its cables come along; what is noted on a cable or a tag only with `notes`.
 */
export function cleanDesk(desk, racks, { notes = false } = {}) {
  const devices = named(
    desk.things.filter(thing => thing.gear),
    ({ gear }) => slug(gear.split('/')[1]),
  );
  const things = desk.things.map(({ id, rack, gear, place, values }) => ({
    id: rack ? racks.get(rack).id : devices.get(id),
    ...(rack ? { rack: racks.get(rack).id } : { gear }),
    place,
    ...(values && Object.keys(values).length && { values }),
  }));
  const now = new Map(desk.things.map(({ id }, index) => [id, things[index].id])),
    rackOf = new Map(desk.things.map(({ id, rack }) => [id, rack]));
  const end = ({ thing, instance, port, was }) => ({
    // The speakers are on every desk and no thing of it.
    thing: now.get(thing) ?? thing,
    ...(instance && { instance: racks.get(rackOf.get(thing)).names.get(instance) }),
    port,
    ...(was && { was }),
  });
  const worn = new Set(desk.cables.flatMap(cable => cable.tags ?? []));
  const tags = (desk.tags ?? []).filter(({ id }) => worn.has(id)),
    tag = new Map(tags.map(({ id, label }) => [id, `desk-tag-${slug(label)}`]));
  return {
    format: desk.format,
    id: DESK,
    things,
    cables: desk.cables.map(({ from, to, color, annotation, tags: own }, index) => ({
      id: `desk-cable-${index + 1}`,
      from: end(from),
      to: end(to),
      ...(color && { color }),
      ...(notes && annotation && { annotation }),
      ...(own?.length && { tags: own.map(id => tag.get(id)) }),
    })),
    ...(tags.length && {
      tags: tags.map(({ id, label, annotation, color }) => ({
        id: tag.get(id),
        label,
        annotation: notes ? annotation : '',
        color,
      })),
    }),
    ...(desk.studio && { studio: desk.studio }),
  };
}

/** The ids of the racks of an example: the first is the current one, any other goes by its short name. */
export const rackIds = shorts => shorts.map((short, index) => (index ? short : CURRENT));

/** Everything the example uses that is not shipped: whoever draws it has to come first. */
export function lacking({ racks, desk }, library, gear) {
  const missing = [];
  const kinds = new Map(racks.flatMap(({ rack }) => rack.instances.map(({ id, definitionId }) => [id, definitionId])));
  const devices = new Map(desk.things.flatMap(({ id, gear: kind }) => (kind ? [[id, kind]] : [])));
  const jackOf = (instance, port) => {
    const kind = kinds.get(instance);
    if (!kind) missing.push(`a cable goes to a module that is not in its case: ${instance}, ${port}`);
    else if (library.has(kind) && !library.get(kind).ports.some(({ id }) => id === port))
      missing.push(`${kind} has no jack ${port}`);
  };
  for (const { rack } of racks) {
    for (const { definitionId, variant, values } of rack.instances) {
      const module = library.get(definitionId);
      if (!module) {
        missing.push(`the module ${definitionId}`);
        continue;
      }
      if (variant && !module.variants?.some(({ id }) => id === variant)) missing.push(`${definitionId} in ${variant}`);
      for (const control of Object.keys(values))
        if (!module.controls.some(({ id }) => id === control))
          missing.push(`${definitionId} has no control ${control}`);
    }
    for (const { from, to } of rack.patch.connections)
      for (const { instanceId, portId } of [from, to]) jackOf(instanceId, portId);
  }
  for (const kind of devices.values()) if (!gear.has(kind)) missing.push(`the device ${kind}`);
  for (const { from, to } of desk.cables)
    for (const { thing, instance, port } of [from, to]) {
      const device = gear.get(devices.get(thing));
      if (devices.has(thing)) {
        if (device && !device.has(port)) missing.push(`${devices.get(thing)} has no jack ${port}`);
      } else if (racks.some(({ id }) => id === thing)) jackOf(instance, port);
    }
  return [...new Set(missing)];
}
