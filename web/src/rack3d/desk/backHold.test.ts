// A hand travels in small steps from the rack to every corner of a device's back: once up, the back must not come down.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import type { Gear } from '../../generated/contracts.ts';
import {
  BACK_HOLD,
  holdBack,
  hullOf,
  NO_BACK,
  outsideOf,
  type BackHold,
  type BackReach,
  type ScreenPoint,
} from '../../model/desk/backHold.ts';
import type { ThingView } from '../../views/desk.ts';
import { backReach } from './backReach.ts';

const DATA = new URL('../../../../data/gear/', import.meta.url);
const GEAR = readdirSync(DATA).flatMap(maker =>
  readdirSync(new URL(`${maker}/`, DATA)).map(
    model => JSON.parse(readFileSync(new URL(`${maker}/${model}/gear.json`, DATA), 'utf8')) as Gear,
  ),
);
const gearNamed = (end: string) => GEAR.find(({ id }) => id.endsWith(end))!;

const WIDTH = 1600,
  HEIGHT = 1000;

/** The camera of the view of the whole desk, turned by `yaw`. */
function cameraAt(yaw: number) {
  const camera = new THREE.PerspectiveCamera(38, WIDTH / HEIGHT, 1, 8000),
    target = new THREE.Vector3(300, 100, 0),
    pitch = 0.55;
  camera.position
    .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(2000)
    .add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  return (point: THREE.Vector3): ScreenPoint => {
    const at = point.clone().project(camera);
    return { x: ((at.x + 1) / 2) * WIDTH, y: ((1 - at.y) / 2) * HEIGHT };
  };
}

const device = (id: string, gear: Gear, x: number, z: number, turn = 0): ThingView & { kind: 'gear' } => ({
  id,
  name: id,
  kind: 'gear',
  gear,
  values: {},
  place: { x, z, turn },
  footprint: { width: gear.size.widthMm, depth: gear.size.depthMm },
});

function world(things: readonly (ThingView & { kind: 'gear' })[], yaw = 0.12) {
  const toScreen = cameraAt(yaw),
    reaches = things.map(thing => backReach(thing, toScreen)),
    rack = hullOf(
      [-260, 260].flatMap(x => [0, 380].flatMap(y => [-200, 200].map(z => toScreen(new THREE.Vector3(x, y, z))))),
    ),
    rackFace = toScreen(new THREE.Vector3(150, 200, 0));
  const nearest = [...things].sort((a, b) => b.place.z * Math.cos(yaw) - a.place.z * Math.cos(yaw));
  let state: BackHold = NO_BACK,
    now = 0,
    at = rackFace;
  const seen: (string | null)[] = [null];
  const pointAt = (next: ScreenPoint, holds: boolean, cableTo: readonly string[]) => {
    const up = reaches.find(({ thing }) => thing === state.up);
    const over =
      up && !outsideOf(up.plate, next)
        ? { thing: up.thing }
        : (() => {
            const found = nearest.find(({ id }) => !outsideOf(reaches.find(r => r.thing === id)!.body, next));
            return found ? { thing: found.id } : !outsideOf(rack, next) ? ('jack' as const) : null;
          })();
    state = holdBack(state, reaches, { at: next, over, cableTo, holds }, (now += 16));
    if (seen.at(-1) !== state.up) seen.push(state.up);
  };
  return {
    rackFace,
    reach: (id: string) => reaches.find(({ thing }) => thing === id)!,
    seen,
    get up() {
      return state.up;
    },
    /** Where the hand begins. */
    start(from: ScreenPoint) {
      at = from;
    },
    /** In steps of a few pixels, as a hand goes. */
    move(to: ScreenPoint, holds = true, cableTo: readonly string[] = []) {
      const from = at,
        steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 5));
      for (let step = 1; step <= steps; step += 1)
        pointAt(
          { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps },
          holds,
          cableTo,
        );
      at = to;
    },
    rest(ms: number, holds = true) {
      for (let left = ms; left > 0; left -= 16) pointAt(at, holds, []);
    },
  };
}

const middle = (points: readonly ScreenPoint[]): ScreenPoint => ({
  x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
  y: points.reduce((sum, { y }) => sum + y, 0) / points.length,
});
/** Just inside the corners of the back, where its outermost jacks are. */
const corners = ({ plate }: BackReach) =>
  plate.map(corner => {
    const centre = middle(plate);
    return { x: corner.x + (centre.x - corner.x) * 0.08, y: corner.y + (centre.y - corner.y) * 0.08 };
  });

test('the devices of the library are tried', () => assert.ok(GEAR.length >= 6));

for (const gear of GEAR)
  for (const [turn, yaw] of [
    [0, 0.12],
    [6, 0.12],
    [12, 0.12],
    [0, 1.3],
    [0, Math.PI - 0.2],
  ] as const)
    test(`${gear.model} turned ${turn * 15}° seen from ${yaw.toFixed(1)}: every corner of the back is reached`, () => {
      const desk = world([device('a', gear, 520, 60, turn)], yaw),
        reach = desk.reach('a');
      desk.move(middle(reach.body));
      assert.equal(desk.up, 'a');
      for (const corner of corners(reach)) {
        desk.move(corner);
        desk.rest(600);
        desk.move(middle(reach.body));
      }
      assert.deepEqual(desk.seen, [null, 'a']);
    });

const two = (a: [string, number, number], b: [string, number, number]) =>
  world([device('a', gearNamed(a[0]), a[1], a[2]), device('b', gearNamed(b[0]), b[1], b[2])]);

test('of two devices close together the one gone to has its back up, and they change once', () => {
  const desk = two(['octatrack-mkii', 460, 80], ['xone-24c', 740, 40]);
  for (const id of ['a', 'b']) {
    const reach = desk.reach(id);
    desk.move(middle(reach.body));
    for (const corner of corners(reach)) desk.move(corner);
    desk.move(middle(reach.body));
  }
  assert.deepEqual(desk.seen, [null, 'a', 'b']);
});

test('in front of the rack, the back stays up over the rack behind it', () => {
  const desk = world([device('a', gearNamed('analog-rytm-mkii'), 0, 380)]),
    reach = desk.reach('a');
  desk.move(middle(reach.body));
  for (const corner of corners(reach)) {
    desk.move(corner);
    desk.rest(600);
  }
  assert.deepEqual(desk.seen, [null, 'a']);
});

test('a device behind another is reached beside it and keeps its back up', () => {
  const desk = two(['boum', 520, 200], ['analog-rytm-mkii', 560, -100]),
    behind = desk.reach('b'),
    beside = { x: Math.max(...behind.body.map(({ x }) => x)) - 20, y: middle(behind.body).y };
  desk.move({ x: beside.x + 200, y: beside.y });
  desk.move(beside);
  assert.equal(desk.up, 'b');
  const changes = desk.seen.length;
  for (const corner of corners(behind).filter(({ x }) => x > middle(behind.plate).x)) desk.move(corner);
  assert.equal(desk.seen.length, changes);
});

test('it comes down only well outside and after a moment, and does not flutter at the edge', () => {
  const desk = world([device('a', gearNamed('octatrack-mkii'), 520, 60)]),
    reach = desk.reach('a'),
    right = Math.max(...reach.full.map(({ x }) => x)),
    { y } = middle(reach.body);
  desk.move(middle(reach.body));
  for (let time = 0; time < 40; time += 1) desk.move({ x: right + BACK_HOLD.keepPx + (time % 2 ? 6 : -6), y });
  assert.deepEqual(desk.seen, [null, 'a']);
  desk.move({ x: right + 130, y });
  assert.equal(desk.up, 'a');
  desk.rest(BACK_HOLD.outsideMs);
  assert.equal(desk.up, null);
});

test('a jack of the rack well away takes the back down at once', () => {
  const desk = world([device('a', gearNamed('octatrack-mkii'), 620, 60)]);
  desk.move(middle(desk.reach('a').body));
  desk.move(desk.rackFace);
  assert.equal(desk.up, null);
});

test('with an empty hand the back comes up at its edge or a cable that ends there, and not over the device', () => {
  const desk = world([device('a', gearNamed('octatrack-mkii'), 520, 60)]),
    reach = desk.reach('a');
  const below = { x: middle(reach.body).x, y: 950 };
  desk.start(below);
  desk.move(middle(reach.body), false);
  assert.equal(desk.up, null);
  desk.move(middle(reach.edge), false);
  assert.equal(desk.up, 'a');
  for (const corner of corners(reach)) desk.move(corner, false);
  assert.deepEqual(desk.seen, [null, 'a']);
  desk.move({ x: 100, y: 900 }, false);
  desk.rest(500, false);
  desk.move({ x: 110, y: 900 }, false, ['a']);
  assert.equal(desk.up, 'a');
});
