import * as THREE from 'three';
import { springStep, type Moving, type Spring } from '../../design/motion.ts';
import { createHandBody, type HandAim } from './body.ts';
import type { HeldOutline } from './shadow.ts';

/** A module in the hand, standing in the block: where its top left corner is from the held point, in millimetres, right and up. */
export type Member = { id: string; x: number; y: number; row: number; hp: number; width: number; height: number };

/** How what is held is turned at rest, in the world. */
export type HandTarget = Omit<HandAim, 'turn'> & { turn: THREE.Quaternion };

type Held = { member: Member; off: [Moving, Moving, Moving]; turn: THREE.Quaternion };

/** Modules that hang together from the hand. Those that stood apart close up into the block while they are lifted. */
export type HandBlock = {
  /** Whether anything hangs here. */
  readonly empty: boolean;
  /** Holds exactly these; `seen` is where each one is now. A new hand sets off from the leader, held at `grip` of its panel. */
  hold(
    members: readonly Member[],
    leader: string,
    grip: { x: number; y: number },
    aim: HandTarget,
    camera: THREE.Camera,
    seen: (id: string) => THREE.Matrix4,
  ): void;
  /** Takes the whole block on from where it is, towards another aim. */
  retake(aim: HandTarget, camera: THREE.Camera): void;
  release(): void;
  step(seconds: number, aim: HandTarget, camera: THREE.Camera, animated: boolean): boolean;
  /** Where the top left corner of each module's panel is now. */
  frames(camera: THREE.Camera): [string, THREE.Matrix4][];
};

const GATHER: Spring = { response: 0.3, damping: 1 };
const ONE = new THREE.Vector3(1, 1, 1);
const HEAVIEST = 2.2,
  LIGHTEST = 0.8,
  USUAL_HP = 12;

export function createHandBlock(): HandBlock {
  const body = createHandBody(),
    held = new Map<string, Held>();
  let weight = 1,
    lever = 1;

  const worldOf = (camera: THREE.Camera) =>
    new THREE.Matrix4().compose(body.point, body.turn, ONE).premultiply(camera.matrixWorld);
  const intoCamera = (aim: HandTarget, camera: THREE.Camera): HandAim => ({
    ...aim,
    turn: camera.quaternion.clone().invert().multiply(aim.turn),
  });
  const frameOf = (world: THREE.Matrix4, { member, off, turn }: Held) =>
    new THREE.Matrix4()
      .compose(new THREE.Vector3(member.x + off[0].value, member.y + off[1].value, off[2].value), turn, ONE)
      .premultiply(world);

  return {
    get empty() {
      return held.size === 0;
    },
    hold(members, leader, grip, aim, camera, seen) {
      const first = members.find(({ id }) => id === leader);
      if (!first) return;
      const hp = members.reduce((sum, member) => sum + member.hp, 0);
      weight = THREE.MathUtils.clamp(Math.sqrt(hp / USUAL_HP), LIGHTEST, HEAVIEST);
      const top = Math.max(...members.map(({ y }) => y)),
        bottom = Math.min(...members.map(({ y, height }) => y - height));
      lever = THREE.MathUtils.clamp(-(top + bottom) / (top - bottom), -1, 1);
      if (!held.size) {
        const frame = seen(leader),
          point = new THREE.Vector3(grip.x, -grip.y, 0).applyMatrix4(frame).applyMatrix4(camera.matrixWorldInverse);
        const turn = camera.quaternion.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(frame));
        body.take(point, turn, intoCamera(aim, camera));
      }
      const back = worldOf(camera).invert(),
        position = new THREE.Vector3(),
        scale = new THREE.Vector3();
      for (const id of held.keys()) if (!members.some(member => member.id === id)) held.delete(id);
      for (const member of members) {
        const known = held.get(member.id);
        if (known) {
          // It stays where it is seen while its place in the block changes.
          known.off[0].value += known.member.x - member.x;
          known.off[1].value += known.member.y - member.y;
          known.member = member;
          continue;
        }
        const turn = new THREE.Quaternion();
        seen(member.id).premultiply(back).decompose(position, turn, scale);
        held.set(member.id, {
          member,
          turn,
          off: [
            { value: position.x - member.x, speed: 0 },
            { value: position.y - member.y, speed: 0 },
            { value: position.z, speed: 0 },
          ],
        });
      }
    },
    retake(aim, camera) {
      body.take(body.point.clone(), body.turn.clone(), intoCamera(aim, camera));
    },
    release() {
      held.clear();
    },
    step(seconds, aim, camera, animated) {
      if (!held.size) return false;
      let moving = body.step(seconds, intoCamera(aim, camera), weight, lever, animated);
      for (const { off, turn } of held.values()) {
        for (const part of off) {
          if (animated) moving = springStep(part, 0, GATHER, seconds, 100) || moving;
          else Object.assign(part, { value: 0, speed: 0 });
        }
        const left = turn.angleTo(new THREE.Quaternion());
        if (left > 1e-3 && animated) {
          turn.slerp(new THREE.Quaternion(), 1 - Math.exp(-seconds / 0.07));
          moving = true;
        } else turn.identity();
      }
      return moving;
    },
    frames(camera) {
      const world = worldOf(camera);
      return [...held].map(([id, item]) => [id, frameOf(world, item)]);
    },
  };
}

/** What the shadow of what hangs in the hand is worked out from: one outline around all of it. */
export function heldOutline(members: readonly Member[], seen: (id: string) => THREE.Matrix4): HeldOutline | null {
  if (!members.length) return null;
  const frame = seen(members[0]!.id),
    local = frame.clone().invert(),
    box = new THREE.Box2(),
    corner = new THREE.Vector3(),
    at = new THREE.Vector2();
  for (const { id, width, height } of members) {
    const toFirst = local.clone().multiply(seen(id));
    for (const x of [0, width])
      for (const y of [0, -height]) {
        corner.set(x, y, 0).applyMatrix4(toFirst);
        box.expandByPoint(at.set(corner.x, corner.y));
      }
  }
  return {
    frame: frame.clone().multiply(new THREE.Matrix4().makeTranslation(box.min.x, box.max.y, 0)),
    width: box.max.x - box.min.x,
    height: box.max.y - box.min.y,
  };
}
