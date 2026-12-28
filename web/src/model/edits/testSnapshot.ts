import type { Desk, Gear, Port, Project, Thing } from '../../generated/contracts.ts';
import { patched } from '../testProject.ts';
import { checked, type EditName, type ParamsOf } from './list.ts';
import { isRefusal, plan, type Planned, type Snapshot } from './plan.ts';

const socket = (id: string, more: Partial<Port> = {}): Port => ({
  id,
  label: id,
  xMm: 0,
  yMm: 0,
  direction: 'in',
  ...more,
});

/** A device with a 3.5 mm jack, a USB one and three controls. */
export const box = {
  id: 'maker/box',
  manufacturer: 'Maker',
  model: 'Box',
  description: 'A box that makes noise',
  size: { widthMm: 200, depthMm: 150 },
  body: { widthMm: 200, depthMm: 150, heightMm: 40 },
  back: { ports: [socket('line'), socket('usb', { socket: 'usb-c' })], controls: [] },
  top: {
    ports: [],
    controls: [
      { id: 'volume', label: 'Volume', kind: 'knob', xMm: 0, yMm: 0, min: 0, max: 10 },
      { id: 'mode', label: 'Mode', kind: 'switch', xMm: 0, yMm: 0, options: ['a', 'b'] },
      { id: 'endless', label: 'Data', kind: 'encoder', xMm: 0, yMm: 0 },
    ],
  },
  sources: [],
} as unknown as Gear;

export const things: readonly Thing[] = [
  { id: 'main', rack: 'main', place: { x: 0, z: 0 } },
  { id: 'box-1', gear: box.id, place: { x: 30, z: 0 } },
];

/** The test rack with the module ids of another one. */
export function secondRack(): Project {
  return JSON.parse(JSON.stringify(patched()).replace(/"(a|b|c|d)"/g, '"$1$1"')) as Project;
}

export function snapshot({
  project = patched(),
  other,
  desk,
}: { project?: Project; other?: Project; desk?: Partial<Desk> } = {}): Snapshot {
  const second: Thing = { id: 'other-thing', rack: 'other', place: { x: -30, z: 0 } };
  return {
    rack: 'main',
    racks: new Map([['main', project], ...(other ? [['other', other] as const] : [])]),
    desk: { format: 1, id: 'on-main', things: [...things, ...(other ? [second] : [])], cables: [], ...desk },
    gear: new Map([[box.id, box]]),
    library: [],
    footprints: new Map(['main', 'other'].map(id => [id, { size: { width: 500, depth: 250 }, beside: [] }])),
    deleted: new Set(),
    nameOf: id => id,
    power: () => 'power',
  };
}

/** Plans an edit that was looked over as one from outside is. */
export function planned<N extends EditName>(name: N, params: ParamsOf<N>, on = snapshot()) {
  const edit = checked(name, params);
  if (isRefusal(edit)) throw new Error(edit.refused);
  return plan(edit, on);
}

/** A desk with two devices, one tagged cable between them and no rack. */
export function rackless(more: Partial<Snapshot> = {}): Snapshot {
  const end = (thing: string) => ({ thing, port: 'line' });
  return {
    ...snapshot({
      desk: {
        things: [
          { id: 'box-1', gear: box.id, place: { x: 30, z: 0 }, values: { volume: 2 } },
          { id: 'box-2', gear: box.id, place: { x: 70, z: 0 } },
        ],
        cables: [{ id: 'd1', from: end('box-1'), to: end('box-2'), color: '#111111', tags: ['t1'] }],
        tags: [{ id: 't1', label: 'Audio', annotation: '', color: '#444444' }],
      },
    }),
    rack: null,
    racks: new Map(),
    footprints: new Map(),
    ...more,
  };
}

export function done(result: ReturnType<typeof plan>): Planned {
  if (isRefusal(result)) throw new Error(result.refused);
  return result;
}

export const refused = (result: ReturnType<typeof plan>): string | null => (isRefusal(result) ? result.refused : null);
