// Going into focus leads to one camera position from every state of the rack, and leaving it leads back. The camera
// director, the special views and the frame are the real ones; only what they draw is left out.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import demo from '../../../data/examples/night-shift/rack.json' with { type: 'json' };
import type { Definition, Project } from '../generated/contracts.ts';
import { PALETTE } from '../model/cableColor.ts';
import { createCaseKit } from '../rack3d/body/kit.ts';
import { buildCabinet } from '../rack3d/cabinet.ts';
import { createCableStand } from '../rack3d/cableStand.ts';
import { movedPose } from '../rack3d/cameraLimits.ts';
import { createCameraRig, type CameraPose } from '../rack3d/cameraRig.ts';
import { createShapeLibrary } from '../rack3d/hardwareShapes.ts';
import type { PickPanel } from '../rack3d/picker.ts';
import { createModuleGeometryLibrary, type ModuleKit } from '../rack3d/moduleObject.ts';
import { createSurfaceLibrary } from '../rack3d/surfaces.ts';
import { createCameraDirector, type CameraDirector } from '../rack3d/view/cameraDirector.ts';
import { createFrame, type Due, type FrameParts } from '../rack3d/view/frame.ts';
import type { SignalDesk } from '../rack3d/view/signalDesk.ts';
import type { SpecialViews } from '../rack3d/view/specialViews.ts';
import { createUpdates, type RackSceneProps } from '../rack3d/view/updates.ts';
import type { SceneRack } from '../views/scene.ts';
import { createSpecialViews } from './specialViews.ts';
import { TAKEOVERS, type Takeover } from './takeoverViews.ts';

const WIDTH = 1600,
  HEIGHT = 900;

/** A panel that stays beside the rack, as far as the camera can tell. */
const panelBeside = {
  dataset: { covers: 'left' },
  matches: () => false,
  getBoundingClientRect: () => ({ x: 0, y: 0, width: 420, height: 800, left: 0, right: 420, top: 0, bottom: 800 }),
};
let covering: unknown[] = [];
Object.assign(globalThis, { document: { querySelectorAll: () => covering } });

/** One module in the rack, one mounted turned, one on the desk; the first feeds the others. */
const definition = (id: string, hp: number) =>
  ({
    id,
    manufacturer: 'm',
    model: id,
    variant: '',
    hp,
    panelHeightMm: 128.5,
    sources: [],
    controls: [],
    ports: [
      { id: 'in', label: 'in', direction: 'in', signal: 'audio', xMm: 8, yMm: 100 },
      { id: 'out', label: 'out', direction: 'out', signal: 'audio', xMm: 14, yMm: 112 },
    ],
  }) as unknown as Definition;
const cable = (id: string, from: string, to: string) => ({
  id,
  color: '#3366ff',
  from: { instanceId: from, portId: 'out' },
  to: { instanceId: to, portId: 'in' },
});
const PROJECT = {
  definitions: [definition('a', 20), definition('b', 8), definition('c', 14)],
  instances: [
    { id: 'rack', definitionId: 'a', status: 'owned', values: {} },
    { id: 'turned', definitionId: 'b', status: 'owned', rotationDeg: 180, values: {} },
    { id: 'desk', definitionId: 'c', status: 'off-rack', values: {} },
  ],
  case: { ...demo.case, placements: [] },
  patch: { connections: [cable('1', 'rack', 'turned'), cable('2', 'rack', 'desk')] },
} as unknown as Project;
const IDS = ['rack', 'turned', 'desk'];
const CABINET = buildCabinet(PROJECT, createCaseKit());

type Scene = {
  props: RackSceneProps;
  views: SpecialViews;
  director: CameraDirector;
  pose(): CameraPose;
  update(next: Partial<RackSceneProps> & Partial<SceneRack>): void;
  run(seconds: number): void;
  /** Modules stand elsewhere in the project from now on. */
  move(id: string, x: number, opened?: string): void;
  orbit(): void;
  resize(): void;
};

/** Where a rack stands on a desk: the first is the desk's own frame, any other is moved and turned in it. */
const PLACES: { where: string; stands: THREE.Matrix4 }[] = [
  { where: '', stands: new THREE.Matrix4() },
  { where: ' of a turned rack', stands: new THREE.Matrix4().makeRotationY(Math.PI / 3).setPosition(700, 0, 150) },
];

function createScene(
  animations: boolean,
  stands: THREE.Matrix4,
  signalDesk: SignalDesk = { parts: () => [], wired: () => null, dispose() {} },
): Scene {
  covering = [];
  const bounds = CABINET.bounds,
    rack = new THREE.Group(),
    panels = new Map<string, PickPanel>(),
    homes = new Map<string, THREE.Matrix4>(),
    objects = new Map<string, THREE.Object3D>();
  const home = (id: string, x: number, y: number) => {
    const turned = id === 'turned',
      width = PROJECT.definitions.find(d => d.id === PROJECT.instances.find(i => i.id === id)!.definitionId)!.hp * 5.08,
      matrix = new THREE.Matrix4().makeTranslation(x, y, bounds.max.z - 40);
    if (turned) matrix.multiply(new THREE.Matrix4().makeRotationZ(Math.PI).setPosition(width, -128.5, 0));
    homes.set(id, matrix);
  };
  stands.decompose(rack.position, rack.quaternion, rack.scale);
  rack.updateMatrixWorld(true);
  const set = (id: string, matrix: THREE.Matrix4) => {
    const object = objects.get(id)!;
    matrix.decompose(object.position, object.quaternion, object.scale);
    object.updateMatrixWorld(true);
  };
  IDS.forEach((id, index) => {
    const object = new THREE.Group();
    objects.set(id, object);
    rack.add(object);
    home(id, bounds.min.x + 60 + index * 160, id === 'desk' ? bounds.min.y : bounds.max.y - 80);
    set(id, homes.get(id)!);
    const definitionId = PROJECT.instances[index]!.definitionId,
      width = PROJECT.definitions.find(d => d.id === definitionId)!.hp * 5.08;
    panels.set(id, { instanceId: id, object, width, height: 128.5, sites: [] } as unknown as PickPanel);
  });
  const modules = {
    all: () =>
      PROJECT.instances.map(instance => ({
        instance,
        definition: PROJECT.definitions.find(d => d.id === instance.definitionId)!,
        object: { group: objects.get(instance.id)! },
      })),
    get: () => undefined,
    preview: (id: string, at: { frame: THREE.Matrix4 }) =>
      set(id, rack.matrixWorld.clone().invert().multiply(at.frame)),
    restore: (ids: string[]) => ids.forEach(id => set(id, homes.get(id)!)),
    withhold() {},
  };
  const anchor = () => ({ position: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1) });
  const puppets = new Map(
    PROJECT.patch.connections.map(({ id }) => [
      id,
      {
        line: [new THREE.Vector3(), new THREE.Vector3(10, -20, 30), new THREE.Vector3(20, 0, 0)],
        plugs: { from: anchor(), to: anchor() },
        rest() {},
        pose() {},
        fade() {},
        dress() {},
        emphasis() {},
      },
    ]),
  );
  const cables = { puppets: () => puppets, emphasise: () => false, hang: () => false, animate: () => false, pass() {} };
  const rig = createCameraRig(() => {});
  rig.setAspect(WIDTH / HEIGHT);
  const host = {
    clientWidth: WIDTH,
    clientHeight: HEIGHT,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }),
  };

  let project = PROJECT,
    props = {
      rack: { project, focusedId: null, found: null, modulesInHand: null, resizingCase: false },
      animations,
      active: true,
      studioEnvironment: false,
      presentation: { faceplateOpacity: 1, cables: 'all' },
      cableInHand: null,
      cameraRequest: undefined,
    } as unknown as RackSceneProps;
  const kit: ModuleKit = {
    geometry: createModuleGeometryLibrary(),
    surfaces: createSurfaceLibrary(),
    faceplates: { isReadable: () => true, awaits: () => false, material: () => null, release() {} } as never,
    markings: { material: () => null } as never,
  };
  let director: CameraDirector;
  const views = createSpecialViews({
    signalDesk,
    modules: modules as never,
    cables: cables as never,
    rig,
    canvas: { addEventListener() {}, removeEventListener() {} } as never,
    kit,
    shapes: createShapeLibrary(),
    unfold() {},
    props: () => props,
    caseBounds: () => bounds,
    stands: () => rack.matrixWorld,
    desk: () => ({ topY: bounds.min.y, caseFrontZ: bounds.max.z, centerX: 0 }),
    viewport: () => ({ width: WIDTH, height: HEIGHT }),
    updateMatrices: () => rack.updateMatrixWorld(true),
    arrive() {},
    wake() {},
    takeCamera: () => director.viewTakes(),
    cameraIsAway: () => director.flying(),
    cameraReturns: () => director.viewsReturned(),
    pointerIsFree: () => false,
  });
  const stand = createCableStand(PALETTE);
  stand.arrange(CABINET, bounds.min.y);
  const built = {
    object: rack,
    panels,
    cabinet: CABINET,
    layout: { topY: bounds.min.y },
    caseKey: 'case',
    rowSurface: () => null,
  };
  director = createCameraDirector({
    host: host as never,
    rig,
    model: built as never,
    // A rack alone on its desk.
    things: { standing: () => [{ kind: 'rack' }], of: () => null, hand: () => built } as never,
    surroundings: {
      layout: { desk: { topY: bounds.min.y } },
      holderBounds: () => stand.bounds().applyMatrix4(rack.matrixWorld),
      holderApart: () => stand.apart(),
    } as never,
    instruments: rack,
    views: views.camera,
    anchors: () => new Map(),
    arrival: { running: () => false, end() {}, aim() {} } as never,
    props: () => props as never,
    loaded: () => true,
    sync() {},
    wake() {},
    invalidate() {},
  });
  const nothing = { step: () => false };
  const due: Due = { rack: false, hand: false, look: false, shadows: false };
  const frame = createFrame(
    {
      rack,
      rig,
      room: { ...nothing, lighting: () => ({ lead() {}, markStale() {}, update: () => false }) },
      host,
      cables,
      held: nothing,
      stand,
      frames: { animate: () => false },
      overlay: { animate: () => false },
      surroundings: { lift: () => false },
      carried: nothing,
      positions: { update: () => rack.updateMatrixWorld(true), show() {} },
      look: { ...nothing, arrival: { running: () => false }, light() {}, show() {} },
      views,
      director,
      pointer: { flush() {} },
      pipeline: { pump() {} },
      props: () => props,
      sync() {},
      invalidate() {},
    } as unknown as FrameParts,
    due,
  );
  const follow = createUpdates({
    rack() {
      views.recall();
      for (const id of IDS) set(id, homes.get(id)!);
      views.refresh();
    },
    search() {},
    hand() {},
    look() {},
    setActive() {},
    deskView() {},
    resize() {},
    nudge() {},
    visit: director.visit,
    request: director.request,
  });
  follow(props);
  director.refit();
  let now = 1000;
  return {
    get props() {
      return props;
    },
    views,
    director,
    pose: rig.pose,
    update({ focusedId, project: changed, ...next }) {
      const inRack = { ...(focusedId !== undefined && { focusedId }), ...(changed && { project: changed }) };
      props = { ...props, ...next, rack: { ...props.rack!, ...inRack } };
      follow(props);
    },
    run(seconds) {
      for (let frames = Math.ceil(seconds * 60); frames > 0; frames -= 1) {
        now += 1000 / 60;
        frame.prepare(now);
      }
    },
    move(id, x, opened = props.opened) {
      home(id, x, bounds.max.y - 260);
      project = { ...project };
      this.update({ project, opened });
    },
    orbit() {
      director.userTakes();
      rig.orbit(-180, 60, HEIGHT);
      rig.pan(90, 40, HEIGHT);
    },
    resize() {
      director.refit();
    },
  };
}

const SETTLE = 6;
/** Brief enough for whatever was started to be still under way. */
const UNDER_WAY = 0.15;
let serial = 0;
const look = (scene: Scene, instanceIds: string[]) =>
  scene.update({ cameraRequest: { serial: (serial += 1), to: 'modules', instanceIds } });
const signal = (scene: Scene, open: boolean) => scene.views.signal.enter(open, scene.props.animations);
const flatView = { camera: { x: 800, y: 450, scale: 1 }, size: { width: WIDTH, height: HEIGHT } };

type State = {
  name: string;
  /** The views that take the rack over which this goes through. */
  through?: Takeover[];
  enter(scene: Scene): void;
  /** Still on its way, so that there is nothing yet to come back to. */
  moving?: boolean;
  /** What happens between going into focus and the module arriving. */
  meanwhile?(scene: Scene): void;
};

const STATES: State[] = [
  { name: 'the plain rack', enter() {} },
  { name: 'a camera turned by hand', enter: scene => scene.orbit() },
  { name: 'looking at other modules, as the guide does', enter: scene => look(scene, ['turned', 'desk']) },
  { name: 'looking at gear on the desk, as after a search', enter: scene => look(scene, ['desk']) },
  {
    name: 'a panel beside the rack',
    enter(scene) {
      covering = [panelBeside];
      scene.director.coverChanged();
    },
  },
  { name: 'the signal world', through: ['signal'], enter: scene => signal(scene, true) },
  {
    name: 'the signal world, looked at closely',
    through: ['signal'],
    enter(scene) {
      signal(scene, true);
      scene.run(SETTLE);
      scene.views.signal.look(['rack', 'desk'], scene.props.animations);
    },
  },
  {
    name: 'the signal world, its camera turned by hand',
    through: ['signal'],
    enter(scene) {
      signal(scene, true);
      scene.run(SETTLE);
      scene.orbit();
    },
  },
  {
    name: 'the signal world still being arranged',
    through: ['signal'],
    moving: true,
    enter(scene) {
      signal(scene, true);
      scene.run(UNDER_WAY);
    },
  },
  {
    name: 'the signal world closing',
    through: ['signal'],
    moving: true,
    enter(scene) {
      signal(scene, true);
      scene.run(SETTLE);
      signal(scene, false);
      scene.run(UNDER_WAY);
    },
  },
  {
    name: 'modules on their way after a change, as in the history',
    through: ['homecoming'],
    moving: true,
    enter(scene) {
      scene.move('rack', 120);
      scene.run(UNDER_WAY);
    },
  },
  {
    name: 'a flight under way',
    moving: true,
    enter(scene) {
      look(scene, ['desk']);
      scene.run(UNDER_WAY);
    },
  },
  {
    name: 'the way out of another focus',
    moving: true,
    enter(scene) {
      scene.update({ focusedId: 'turned' });
      scene.run(SETTLE);
      scene.update({ focusedId: null });
      scene.run(UNDER_WAY);
    },
  },
  {
    name: 'the flat view',
    through: ['flat'],
    moving: true,
    enter(scene) {
      scene.views.fold('plan', flatView, () => {});
      scene.run(SETTLE);
    },
    // The 3D view puts the rack up again when it comes back with a module in focus.
    meanwhile: scene => scene.views.stand(),
  },
  { name: 'a window that changes size', enter() {}, meanwhile: scene => scene.resize() },
];

const assertAt = (actual: CameraPose, expected: CameraPose, what: string) => {
  const off = actual.target.distanceTo(expected.target) + Math.abs(actual.distance - expected.distance),
    turned = Math.abs(Math.sin((actual.yaw - expected.yaw) / 2)) + Math.abs(actual.pitch - expected.pitch);
  assert.ok(off < 1 && turned < 1e-3, `${what}: ${off.toFixed(1)} mm and ${turned.toFixed(3)} rad off`);
};

test('every view that takes the rack over is one of the states', () => {
  const covered = new Set(STATES.flatMap(({ through = [] }) => through));
  assert.deepEqual([...covered].sort(), [...TAKEOVERS].sort());
});

for (const animations of [true, false]) {
  const plain = new Map(
    IDS.map(id => {
      const scene = createScene(animations, PLACES[0]!.stands);
      scene.run(SETTLE);
      scene.update({ focusedId: id });
      scene.run(SETTLE);
      return [id, scene.pose()];
    }),
  );
  for (const { where, stands } of PLACES)
    for (const { name, enter, moving, meanwhile } of STATES)
      test(`focus from ${name}${where}${animations ? '' : ', without animations'}`, () => {
        for (const id of IDS) {
          const scene = createScene(animations, stands);
          scene.run(SETTLE);
          enter(scene);
          if (!moving) scene.run(SETTLE);
          const before = scene.pose();
          scene.update({ focusedId: id });
          meanwhile?.(scene);
          scene.run(SETTLE);
          assertAt(scene.pose(), movedPose(plain.get(id)!, stands), `focus on ${id}`);
          scene.update({ focusedId: null });
          scene.run(SETTLE);
          if (!moving) assertAt(scene.pose(), before, `back from ${id}`);
        }
      });
}

test('a module moved within its rack travels there; one of another rack with the same id is simply there', () => {
  const scene = createScene(true, new THREE.Matrix4());
  scene.run(SETTLE);
  scene.move('rack', CABINET.bounds.min.x + 400);
  assert.equal(scene.views.away(), true);
  scene.run(SETTLE);
  scene.move('rack', CABINET.bounds.min.x + 60, 'another rack');
  assert.equal(scene.views.away(), false);
});

/** A desk with a device that the signal world takes in, which is moved while the view still has it elsewhere. */
function movedWhileAway(close: boolean) {
  const device = new THREE.Group();
  const wired = {
    ...PROJECT,
    instances: [...PROJECT.instances, { id: 'device', definitionId: 'c', status: 'owned', values: {} }],
    patch: { connections: [...PROJECT.patch.connections, cable('3', 'rack', 'device')] },
  } as unknown as Project;
  const scene = createScene(false, new THREE.Matrix4(), {
    // Like the devices of a desk, it remembers where it stood when the view took note of it.
    *parts() {
      const home = device.position.clone();
      yield [
        'device',
        {
          object: device,
          size: { width: 70, height: 128.5 },
          panel: new THREE.Matrix4(),
          place(seen: THREE.Matrix4) {
            seen.decompose(device.position, device.quaternion, device.scale);
            device.updateMatrixWorld(true);
          },
          restore() {
            device.position.copy(home);
            device.updateMatrixWorld(true);
          },
          awayJack: () => null,
        },
      ];
    },
    wired: () => ({ project: wired, caseBounds: CABINET.bounds }),
    dispose() {},
  });
  signal(scene, true);
  scene.run(SETTLE);
  assert.notEqual(device.position.length(), 0, 'the view has taken it elsewhere');
  // Closed in one step, the view is no longer open, and has the device until a frame brings it home.
  if (close) signal(scene, false);
  scene.views.recall();
  device.position.set(100, 0, 0);
  device.updateMatrixWorld(true);
  scene.views.refresh();
  scene.run(SETTLE);
  if (!close) signal(scene, false);
  scene.run(SETTLE);
  assert.deepEqual(device.position.toArray(), [100, 0, 0]);
}

test('a device moved on the desk while an open view has it elsewhere is back at its new place afterwards', () =>
  movedWhileAway(false));

test('so is one moved right after the view was closed in one step, before a frame has brought it home', () =>
  movedWhileAway(true));
