import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Control, Definition, Instance, Port } from '../generated/contracts.ts';
import { libraryModules } from '../model/testLibrary.ts';
import { createHardwareBatches } from './hardwareBatches.ts';
import { capTop, describePanelHardware, detentParts } from './hardwareParts.ts';
import { createShapeLibrary } from './hardwareShapes.ts';
import { createSurfaceLibrary } from './surfaces.ts';

const instance = { id: 'x', definitionId: 'd', status: 'owned', values: {} } as Instance;
const definitionWith = (controls: Partial<Control>[]) =>
  ({
    id: 'd',
    manufacturer: '',
    model: '',
    variant: '',
    hp: 20,
    panelHeightMm: 128.5,
    sources: [],
    ports: [],
    controls: controls.map((control, index) => ({
      id: `c${index}`,
      label: '',
      kind: 'knob',
      xMm: 20 + index * 40,
      yMm: 60,
      ...control,
    })),
  }) as unknown as Definition;

test('every jack and independent control in the library gets a body', () => {
  let checked = 0;
  for (const definition of libraryModules()) {
    for (const site of describePanelHardware(definition, instance).sites) {
      assert.ok(site.volume, `${definition.id} ${site.kind} ${site.id} has no body`);
      checked += 1;
    }
  }
  assert.ok(checked > 500, `only ${checked} sites were checked`);
});

test('a fader cap sits at its value', () => {
  const definition = definitionWith([{ kind: 'fader', min: 0, max: 10 }]);
  const capY = (value: number) =>
    describePanelHardware(definition, { ...instance, values: { c0: value } }).parts.find(
      part => part.shape === 'faderCap',
    )!.position[1];
  assert.ok(capY(10) > capY(5) && capY(5) > capY(0));
});

const slotted = (control: Partial<Control>, value?: string | number) =>
  describePanelHardware(definitionWith([control]), { ...instance, values: value === undefined ? {} : { c0: value } });

test('a horizontal fader turns its slot, cap and pointer volume, with low on the left', () => {
  const control = { kind: 'fader', axis: 'horizontal', travelMm: 30, diameterMm: 7, min: 0, max: 10 } as const;
  const { parts, sites } = slotted(control, 0);
  const volume = sites[0]!.volume!;
  assert.deepEqual([volume.width, volume.height, volume.shape === 'box' && volume.angleDeg], [7, 30, 90]);
  const [plate] = parts,
    cap = parts.find(part => part.shape === 'faderCap')!;
  assert.deepEqual([plate!.scale[0], plate!.scale[1], plate!.turn, cap.turn], [7, 30, -Math.PI / 2, -Math.PI / 2]);
  assert.ok(cap.position[0] < 20 && Math.abs(cap.position[1] + 60) < 1e-9);
});

test('a slide has a slot and a ribbed cap instead of a bat, and steps through its options', () => {
  const control = { kind: 'switch', physicalType: 'slide', travelMm: 12, options: ['a', 'b', 'c'] } as const;
  const capY = (value?: string) => slotted(control, value).parts.find(part => part.shape === 'slideCap')!.position[1];
  const { parts } = slotted(control);
  assert.equal(
    parts.some(part => part.shape === 'bat' || part.shape === 'toggleNut'),
    false,
  );
  assert.ok(parts.some(part => part.finish === 'bore' && part.scale[1] === 12));
  assert.ok(capY('c') > capY('b') && capY('b') > capY('a'));
  assert.equal(capY(), capY('a'));
});

test('a cap travels the full slot without leaving it', () => {
  for (const control of [
    { kind: 'fader', travelMm: 35.6 },
    { kind: 'switch', physicalType: 'slide', travelMm: 6.1, min: 0, max: 10 },
  ] as const) {
    for (const [value, end] of [
      [0, -1],
      [10, 1],
    ] as const) {
      const cap = slotted(control, value).parts.find(part => part.shape === 'faderCap' || part.shape === 'slideCap')!;
      // The cap's end meets the slot's end.
      assert.ok(Math.abs(cap.position[1] + 60 - (end * (control.travelMm - cap.scale[1])) / 2) < 1e-9);
    }
  }
});

test('rotary detents stand at the angles given, clockwise from straight up', () => {
  const marks = detentParts(10, -20, 5, [0, Math.PI / 2, Math.PI, Math.PI * 1.5]);
  assert.deepEqual(
    marks.map(({ position: [x, y] }) => [Math.round((x - 10) * 10) / 10, Math.round((y + 20) * 10) / 10]),
    [
      [0, 5.4],
      [5.4, 0],
      [0, -5.4],
      [-5.4, 0],
    ].map(([x, y]) => [x! + 0, y! + 0]),
  );
});

const patch = (color: Rgb) => Array.from({ length: 9 }, () => color);
/** Which way the lever of the only switch points on the panel, as it is drawn: the batch's own transform. */
function leverDirection(control: Partial<Control>, value: string) {
  const { parts } = describePanelHardware(definitionWith([{ kind: 'switch', options: ['a', 'b'], ...control }]), {
    ...instance,
    values: { c0: value },
  });
  const batches = createHardwareBatches(createShapeLibrary(), createSurfaceLibrary()),
    host = new THREE.Group();
  batches.set('x', host, parts);
  batches.sync();
  const lever = batches.object.children.find(mesh => mesh.name.startsWith('hardware:bat:')) as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4();
  lever.getMatrixAt(0, matrix);
  return new THREE.Vector3().setFromMatrixColumn(matrix, 2).normalize();
}

test('a lever tips up and down, or left and right on a horizontal switch', () => {
  const round = (vector: THREE.Vector3) => [vector.x, vector.y].map(value => Math.sign(Math.round(value * 100)) + 0);
  assert.deepEqual(
    [round(leverDirection({}, 'a')), round(leverDirection({}, 'b'))],
    [
      [0, -1],
      [0, 1],
    ],
  );
  assert.deepEqual(
    [round(leverDirection({ axis: 'horizontal' }, 'a')), round(leverDirection({ axis: 'horizontal' }, 'b'))],
    [
      [-1, 0],
      [1, 0],
    ],
  );
});

test('a colour makes a jack collar and a plastic lever, and without one both stay metal', () => {
  const definition = {
    ...definitionWith([{ kind: 'switch', color: '#1f5fbf' }, { kind: 'switch' }]),
    ports: [
      { id: 'red', label: '', xMm: 10, yMm: 100, direction: 'in', color: '#c8232c' },
      { id: 'bare', label: '', xMm: 40, yMm: 100, direction: 'in' },
    ] as Port[],
  };
  const { parts, sites } = describePanelHardware(definition, instance);
  const collars = parts.filter(part => part.shape === 'jackCollar'),
    [redNut, bareNut] = parts.filter(part => part.shape === 'nut');
  assert.deepEqual(
    collars.map(part => [part.color, part.position[0]]),
    [[0xc8232c, 10]],
  );
  // The collar takes the jack's size, so outlines and pointers stay as for a metal one.
  assert.equal(collars[0]!.scale[0], bareNut!.scale[0]);
  assert.ok(redNut!.scale[0] < bareNut!.scale[0]);
  assert.equal(sites[0]!.volume!.width, sites[1]!.volume!.width);
  assert.deepEqual(
    parts.filter(part => part.shape === 'bat').map(part => [part.finish, part.color]),
    [
      ['plastic', 0x1f5fbf],
      ['nickel', undefined],
    ],
  );
});

test('a fader cap takes its colour, with a mark that shows on it', () => {
  const cap = (color?: string) => {
    const { parts } = slotted({ kind: 'fader', travelMm: 30, color });
    return [
      parts.find(part => part.shape === 'faderCap')!.color,
      parts.find(part => part.shape === 'box' && part.finish === 'paint')!.color,
    ];
  };
  assert.deepEqual(cap(), [0x141517, 0xf0efe9]);
  assert.deepEqual(cap('#f0efe9'), [0xf0efe9, 0x141517]);
});

test('a joystick stands upright on its base whatever is noted', () => {
  const parts = (value?: string) => slotted({ kind: 'joystick', diameterMm: 12 }, value).parts;
  assert.deepEqual(parts('top left'), parts());
  assert.equal(slotted({ kind: 'joystick', diameterMm: 12 }).sites[0]!.volume!.width, 12);
  assert.ok(parts().some(part => part.shape === 'bat' && !part.tilt));
});

test('glass and screws are where the definition says, and screws otherwise where the width puts them', () => {
  const at = (more: Partial<Definition>, shape: 'glass' | 'screw') =>
    describePanelHardware({ ...definitionWith([]), ...more }, instance)
      .parts.filter(part => (shape === 'glass' ? part.finish === 'glass' : part.shape === 'screw'))
      .map(part => [part.position[0], -part.position[1]]);
  assert.deepEqual(at({ screens: [{ x: 1, y: 2, width: 10, height: 4 }] }, 'glass'), [[6, 4]]);
  assert.deepEqual(at({}, 'glass'), []);
  assert.equal(at({}, 'screw').length, 4);
  assert.deepEqual(
    at(
      {
        screws: [
          { x: 7.5, y: 3 },
          { x: 7.5, y: 125.5 },
        ],
      },
      'screw',
    ),
    [
      [7.5, 3],
      [7.5, 125.5],
    ],
  );
  assert.deepEqual(at({ screws: [] }, 'screw'), []);
});

test('a tilted fader runs its cap along the slant, high end up and to the right', () => {
  const control = { kind: 'fader', angleDeg: 45, travelMm: 30, diameterMm: 3, min: 0, max: 10 } as const;
  const cap = (value: number) => slotted(control, value).parts.find(part => part.shape === 'faderCap')!;
  const [lowX, lowY] = cap(0).position,
    [highX, highY] = cap(10).position;
  assert.ok(highX > 20 && highY > -60 && lowX < 20 && lowY < -60);
  assert.ok(Math.abs(highX - lowX - (highY - lowY)) < 1e-9);
  assert.equal(cap(0).turn, -Math.PI / 4);
});

test('a measured cap is as wide and long as said, and a toggle can lean another way', () => {
  const cap = slotted({ kind: 'fader', travelMm: 30, diameterMm: 3, capWidthMm: 9, capLengthMm: 2.5 }).parts.find(
    part => part.shape === 'faderCap',
  )!;
  assert.deepEqual([cap.scale[0], cap.scale[1]], [9, 2.5]);
  const diagonal = leverDirection({ angleDeg: -45 }, 'b');
  assert.ok(diagonal.x < -0.1 && diagonal.y > 0.1 && Math.abs(diagonal.x + diagonal.y) < 1e-6);
});

test('a plain skirt is a foot the knob stands on, a numbered one stays flat print', () => {
  const knob = { diameterMm: 20, grip: 'notched', mark: 'tab' } as const;
  const built = (ink?: string) => slotted({ ...knob, skirt: { color: '#1d1d1f', knob: 0.8, ...(ink && { ink }) } });
  const width = (ink?: string) => built(ink).sites[0]!.volume!.width;
  assert.deepEqual([width(), width('#000000')], [20, 16]);
  const reach = (ink?: string) =>
    Math.max(
      ...built(ink)
        .parts.filter(part => part.shape === 'indicator')
        .map(part => Math.hypot(part.position[0] - 20, part.position[1] + 60) + part.scale[1]),
    );
  assert.ok(Math.abs(reach() - 9.8) < 1e-9 && reach('#000000') < 8);
});

test('a jack can have a coloured sleeve in its nut, and a knob as many flutes in 3D as said', () => {
  const port = { id: 'p', label: '', xMm: 10, yMm: 100, direction: 'in', nut: 'hex', sleeveColor: '#141416' } as Port;
  const { parts } = describePanelHardware({ ...definitionWith([]), ports: [port] }, instance);
  assert.ok(parts.some(part => part.finish === 'plastic' && part.color === 0x141416));
  const shapes = slotted({ diameterMm: 15, grip: 'fluted', flutes: 16 }).parts.map(part => part.shape);
  assert.ok(shapes.includes('knobFluted/16'));
});

test('a switch with a keycap rocks, pressed at the end its value says', () => {
  const rock = (value: string) =>
    slotted(
      { kind: 'switch', axis: 'horizontal', options: ['lin', 'exp'], keycap: { widthMm: 18, heightMm: 11 } },
      value,
    );
  const cap = (value: string) => rock(value).parts.findLast(part => part.shape === 'keycap')!;
  assert.equal(cap('lin').tilt, -cap('exp').tilt!);
  assert.equal(rock('lin').sites[0]!.volume!.width, 18);
});

test('a clear cap has a lamp, a pointed key is a triangle, and screw heads and nuts take their colours', () => {
  const lit = slotted({ kind: 'button', diameterMm: 9, capFinish: 'clear', color: '#e04030' }).parts;
  assert.ok(lit.some(part => part.finish === 'clear' && part.color === 0xe04030));
  const arrow = slotted({ kind: 'button', keycap: { widthMm: 9, heightMm: 8, point: 'left' } }).parts;
  assert.deepEqual(
    arrow.filter(part => part.shape === 'triangle').map(part => part.turn),
    [Math.PI / 2, Math.PI / 2],
  );
  const drawnOnly = describePanelHardware(
    { ...definitionWith([]), ports: [], screws: [], sockets: [{ socket: 'usb-a', x: 10, y: 40, widthMm: 14 }] },
    instance,
  );
  assert.ok(drawnOnly.parts.some(part => part.position[0] === 10 && part.position[1] === -40));
  assert.deepEqual(drawnOnly.sites, []);
  const port = { id: 'p', label: '', xMm: 10, yMm: 100, direction: 'in', nutColor: '#141416' } as Port;
  const { parts } = describePanelHardware(
    { ...definitionWith([]), ports: [port], screws: [], screwHeads: [{ x: 5, y: 40, diameterMm: 7 }] },
    instance,
  );
  assert.equal(parts.find(part => part.shape === 'nut')!.color, 0x141416);
  assert.deepEqual(
    parts.filter(part => part.shape === 'screw').map(part => part.scale[0]),
    [7],
  );
});

test('a quarter-inch jack has a wide hole, a DIN key turns, and a flat pad is only print', () => {
  const at = (port: Partial<Port>) =>
    describePanelHardware(
      { ...definitionWith([]), screws: [], ports: [{ id: 'p', label: '', xMm: 20, yMm: 60, ...port } as Port] },
      instance,
    ).parts;
  const bore = at({ diameterMm: 14, socket: '6.35' }).find(part => part.finish === 'bore')!;
  assert.equal(bore.scale[0], 6.35);
  const key = at({ diameterMm: 16, socket: 'din', turnDeg: 180 }).find(part => part.shape === 'box')!;
  assert.ok(key.position[1] < -60);
  const pad = { kind: 'button', physicalType: 'touchpad', keycap: { widthMm: 20, heightMm: 60, flat: true } } as const;
  const flat = slotted(pad);
  assert.equal(flat.parts.filter(part => part.shape !== 'screw').length, 0);
  assert.equal(flat.sites[0]!.volume!.width, 20);
});

test('a knob looks as the library says, and else is black plastic', () => {
  const look = (control: Partial<Control>) =>
    describePanelHardware(definitionWith([{ diameterMm: 10, ...control }]), instance)
      .parts.filter(part => part.shape === 'knob' || part.shape === 'knobSmooth' || part.shape === 'capInsert')
      .map(part => [part.finish, part.color]);
  assert.deepEqual(look({}), [
    ['plastic', 0x17191b],
    ['plastic', 0x1d2022],
  ]);
  assert.deepEqual(look({ bodyFinish: 'metal', color: '#c8232c' }), [
    ['metal', 0xb2b5b8],
    ['plastic', 0xc8232c],
  ]);
  assert.deepEqual(look({ bodyColor: '#141517', capFinish: 'metal' }), [
    ['plastic', 0x141517],
    ['metal', 0xb2b5b8],
  ]);
});

test('the sockets of gear: pins stand in an output and holes lie in an input, and phono jacks stand out', () => {
  const at = (port: Partial<Port>) =>
    describePanelHardware(
      { ...definitionWith([]), screws: [], ports: [{ id: 'p', label: '', xMm: 20, yMm: 60, ...port } as Port] },
      instance,
    );
  const pins = (direction: Port['direction']) =>
    at({ diameterMm: 24, socket: 'xlr', direction }).parts.filter(
      ({ shape, scale }) => (shape === 'button' || shape === 'disc') && scale[0] < 3,
    );
  assert.deepEqual(
    pins('out').map(({ finish }) => finish),
    ['nickel', 'nickel', 'nickel'],
  );
  assert.deepEqual(
    pins('in').map(({ finish }) => finish),
    ['bore', 'bore', 'bore'],
  );
  assert.ok(at({ diameterMm: 24, socket: 'combo' }).parts.some(({ scale }) => scale[0] === 6.35));
  const phono = at({ diameterMm: 8.3, socket: 'rca', color: '#c03030' });
  assert.ok(phono.parts.some(({ color }) => color === 0xc03030));
  assert.ok(phono.sites[0]!.volume!.depth > at({ diameterMm: 8.3 }).sites[0]!.volume!.depth);
  assert.equal(at({ diameterMm: 9, socket: 'usb-c' }).parts[0]!.scale[1] < 4, true);
});

test('lettering lies on the tops of level keys, just above their caps', () => {
  const keycap = { widthMm: 11, heightMm: 11 };
  const keys = definitionWith([
    { kind: 'button', keycap },
    { kind: 'button', keycap, grip: 'pad' },
    { kind: 'button', keycap: { ...keycap, point: 'left' } },
    { kind: 'button', diameterMm: 8 },
  ]);
  const { caps } = describePanelHardware(keys, instance);
  assert.deepEqual(
    caps.map(({ shape }) => shape),
    ['keycap', 'pad'],
  );
  for (const cap of caps) {
    const [left, right] = capTop(cap),
      high = left![2] - cap.position[2];
    assert.ok(high > cap.scale[2] && high < cap.scale[2] + 0.1);
    assert.ok(right![0] - left![0] < cap.scale[0]);
  }
});

test('lettering leans with its rocker, whichever way that travels', () => {
  const heights = (axis: 'horizontal' | undefined, value: string) => {
    const { caps } = slotted(
      { kind: 'switch', axis, options: ['off', 'on'], keycap: { widthMm: 18, heightMm: 12 } },
      value,
    );
    return capTop(caps[0]!);
  };
  // Counterclockwise from the lower left corner; the first option is the lower or the left end.
  const [low, , , high] = heights(undefined, 'off');
  assert.ok(low![2] < high![2] && low![1] < high![1]);
  const highest = heights('horizontal', 'off').reduce((a, b) => (b[2] > a[2] ? b : a));
  assert.ok(highest[0] > 20);
});

test('a part stands out as far as said, with whatever carries it, and takes that room', () => {
  const top = ({ parts }: ReturnType<typeof slotted>) =>
    Math.max(...parts.filter(({ shape }) => shape !== 'screw').map(({ position, scale }) => position[2] + scale[2]));
  const round = { mark: 'none', color: '#17191b' } as const,
    keycap = { widthMm: 12, heightMm: 12 };
  for (const control of [
    { kind: 'knob', diameterMm: 32, ...round },
    { kind: 'knob', diameterMm: 32, grip: 'bar', skirt: { color: '#1d1d1f', knob: 0.8 }, ...round },
    { kind: 'button', diameterMm: 10 },
    { kind: 'button', keycap },
    { kind: 'button', keycap, grip: 'pad' },
    { kind: 'switch' },
  ] as const) {
    const built = slotted({ ...control, riseMm: 13 });
    assert.ok(Math.abs(top(built) - 16) < 0.4, `${JSON.stringify(control)}: ${top(built)}`);
    assert.equal(built.sites[0]!.volume!.depth, 13);
  }
});

test('the inner knob of a double one stands on the outer, however high that is', () => {
  const knobs = (riseMm?: number) =>
    describePanelHardware(
      definitionWith([
        { diameterMm: 20, riseMm, xMm: 20 },
        { diameterMm: 10, xMm: 20 },
      ]),
      instance,
    ).sites.map(({ volume }) => volume!.depth);
  const [outer, inner] = knobs(),
    [high, onIt] = knobs(9);
  assert.equal(high, 9);
  assert.ok(Math.abs(onIt! - 9 - (inner! - outer!)) < 1e-9);
});

test('what stands in a sunk field stands on its floor, down to the pointer of a knob at its edge', () => {
  const definition = {
    ...definitionWith([{ diameterMm: 12 }, { kind: 'button', keycap: { widthMm: 11, heightMm: 11 } }]),
    ports: [{ id: 'p', label: '', xMm: 20, yMm: 100, direction: 'in' }] as Port[],
    screws: [],
  };
  const level = describePanelHardware(definition, instance),
    sunk = describePanelHardware(definition, instance, x => (x < 21 ? 7 : 0));
  const fall = (at: number) => level.parts[at]!.position[2] - sunk.parts[at]!.position[2];
  level.parts.forEach(({ position: [x] }, index) =>
    assert.ok(Math.abs(fall(index) - (x < 40 ? 7 : 0)) < 1e-9, `${index}`),
  );
  const [jack, knob, key] = sunk.sites;
  assert.deepEqual([jack!.base, knob!.base, key!.base], [-4, -4, 3]);
  assert.ok(jack!.kind === 'port' && jack.seat < 0);
});

test('a keyboard is drawn as one, its black keys above the white, and is in the way of cables', () => {
  const keyboard = { first: 'C', keys: 25, x: 10, y: 40, widthMm: 350, whiteMm: 100, blackMm: 62, riseMm: 6 } as const;
  const { parts, sites, bulks } = describePanelHardware(
    { ...definitionWith([]), hp: 80, screws: [], keyboard },
    instance,
  );
  assert.deepEqual([parts.length, sites.length], [25, 0]);
  assert.equal(new Set(parts.map(({ shape, finish }) => `${shape}:${finish}`)).size, 1);
  const tops = parts.map(({ position, scale }) => position[2] + scale[2]);
  assert.ok(Math.max(...tops) > 3 + 6 + 8);
  assert.equal(Math.min(...tops), 3 + 6);
  // It hangs over the panel's edge, so its front reaches below the panel's surface.
  assert.ok(Math.min(...parts.map(({ position }) => position[2])) < 0);
  assert.equal(bulks[0]!.volume.depth, Math.max(...tops) - 3);
});
