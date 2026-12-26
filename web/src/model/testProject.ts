import type { Connection, Endpoint, Port, Project } from '../generated/contracts.ts';

export const jack = (name: string): Endpoint => {
  const [instanceId, portId] = name.split('.');
  return { instanceId: instanceId!, portId: portId! };
};
export const cable = (id: string, from: string, to: string): Connection => ({
  id,
  from: jack(from),
  to: jack(to),
  color: '#83bbff',
});

const port = (id: string): Port => ({
  id,
  label: id.toUpperCase(),
  xMm: 0,
  yMm: 0,
  direction: id.startsWith('out') ? 'out' : id.startsWith('in') ? 'in' : 'both',
});

/** Modules `a`, `b`, `c` and `d`, each with jacks out1, out2, in1, in2, mult1 and mult2, for tests about patching. */
export function patched(...connections: Connection[]): Project {
  const definition = {
    manufacturer: 'Maker',
    variant: '',
    hp: 8,
    panelHeightMm: 128.5,
    controls: [{ id: 'level', label: 'Level', kind: 'knob', xMm: 0, yMm: 0 }],
    sources: [],
  };
  const names = ['a', 'b', 'c', 'd'];
  return {
    version: 1,
    name: 'Test',
    definitions: names.map(id => ({
      ...definition,
      id: `def-${id}`,
      model: id.toUpperCase(),
      ports: ['out1', 'out2', 'in1', 'in2', 'mult1', 'mult2'].map(port),
    })),
    instances: names.map(id => ({ id, definitionId: `def-${id}`, status: 'owned', values: {} })),
    case: {
      name: 'Case',
      banks: [],
      sourceNotes: [],
      geometryConfidence: 'test',
      rows: [{ id: 'r', bankId: 'k', label: 'Top', capacityHp: 84, pitchMm: 133.35, offsetMm: 0 }],
      placements: names.map((instanceId, index) => ({ instanceId, rowId: 'r', xHp: index * 8 })),
    },
    patch: {
      connections,
      paths: [
        {
          id: 'audio',
          label: 'Audio',
          annotation: 'Main voice',
          color: '#fbbf24',
          connectionIds: connections.slice(0, 1).map(({ id }) => id),
        },
      ],
    },
  } as Project;
}
