import * as THREE from 'three';
import type { Patched } from '../../model/patched.ts';
import { LIT } from '../../design/scene.ts';
import type { Project } from '../../generated/contracts.ts';
import type { LitScene } from '../../rack3d/attention.ts';
import type { CameraPose, CameraRig } from '../../rack3d/cameraRig.ts';
import { PANEL_SURFACE_Z } from '../../rack3d/hardwareParts.ts';
import type { KeyPlace } from '../../rack3d/lighting.ts';
import type { FollowingCables } from '../followingCables.ts';
import type { MovableRack } from '../movableRack.ts';
import type { Director, Layout } from '../motion/director.ts';
import type { Pose } from '../motion/pose.ts';
import { glide, type Timing } from '../motion/travel.ts';
import type { FlatPlan } from './flatPlan.ts';
import { flatStage } from './flatStage.ts';

/**
 * The way between the rack in the room and the same rack as a flat plan. The rows fold out in front of the case while the
 * camera steps far back and looks through an ever longer lens, until nothing is left of the perspective. At the end every
 * panel lies exactly where the flat view draws it, so that can take over unseen.
 */
export type FlatPassage = {
  /**
   * Lays out the plan. Every module has to be where it belongs, and every cable has to hang. `bounds` is what all of it
   * takes, as seen from the rack.
   */
  read(project: Patched, plan: FlatPlan, bounds: THREE.Box3, cameFrom: CameraPose): void;
  /** `progress` leads from the rack at 0 to the plan at 1. It takes the camera along. */
  show(progress: number): void;
  light(): LitScene;
  keyLight(): KeyPlace;
};

/** From so far away, the height of a knob shifts nothing by more than a pixel. */
const FAR_MM = 9000;
const ROWS_SPREAD = 0.2;
/**
 * The light over the plan, in millimetres. Nothing on its way there may leave it, or it would darken and come up again:
 * so it holds the plan and all that stands until most have arrived, and only then closes in on the plan.
 */
const WIDE = 5000,
  LIT_DEPTH = 70,
  REACH = 300,
  LIT_EDGE = 24,
  CLOSES_FROM = 0.7;
const KEY = { across: -900, up: 900, ahead: 2300 };

export function createFlatPassage({
  rack,
  cables,
  director,
  rig,
  updateMatrices,
}: {
  rack: MovableRack;
  cables: FollowingCables;
  director: Director;
  rig: CameraRig;
  updateMatrices(): void;
}): FlatPassage {
  let fading: ReadonlySet<string> = new Set(),
    layout: Layout = { modules: new Map() },
    from: CameraPose | null = null,
    to: CameraPose | null = null,
    drawn = false;
  const object = new THREE.Object3D(),
    place = {
      key: 'plan',
      object,
      center: new THREE.Vector3(),
      half: new THREE.Vector3(WIDE, WIDE, WIDE),
      light: 1,
      soft: WIDE,
    };
  const flat = new THREE.Box3(),
    everything = new THREE.Box3(),
    box = new THREE.Box3();
  const lit = { room: 1, places: [place] },
    key: KeyPlace = { from: new THREE.Vector3(), onto: new THREE.Vector3(), part: 0 };

  return {
    read(project, plan, bounds, cameFrom) {
      // The plan stands in the world, facing the front; modules and lamps count from where the rack stands.
      const stands = rack.stands(),
        toRack = stands.clone().invert(),
        unturned = new THREE.Quaternion().setFromRotationMatrix(toRack),
        onPlan = flatStage(bounds.clone().applyMatrix4(stands), plan.extent);
      const middle = { x: plan.extent.x + plan.extent.width / 2, y: plan.extent.y + plan.extent.height / 2 };
      const modules = new Map<string, Pose>(),
        timing = new Map<string, Timing>(),
        last = Math.max(1, plan.rows.length - 1);
      plan.rows.forEach((ids, row) => {
        for (const id of ids)
          timing.set(id, { start: (ROWS_SPREAD * row) / last, end: 1 - ROWS_SPREAD * (1 - row / last) });
      });
      for (const [id, { x, y, width, height }] of plan.modules) {
        const size = rack.size(id);
        if (size)
          modules.set(id, {
            position: onPlan(x + width / 2, y + height / 2).applyMatrix4(toRack),
            quaternion: unturned,
            scale: width / size.width,
          });
      }
      layout = { modules, timing };
      cables.read(project);
      fading = plan.fading;
      for (const cable of cables.all()) {
        const line = plan.cables.get(cable.id),
          depth = cable.jacks.map(({ position: { z: seat } }) => seat);
        // Plugs keep their height over the panel, and the cable stays above everything it crosses.
        cables.shape(
          cable.id,
          line
            ? line.map(({ x, y }, index) => {
                const t = index / (line.length - 1);
                return onPlan(x, y, depth[0]! * (1 - t) + depth[1]! * t + 18 + 34 * Math.sin(Math.PI * t));
              })
            : null,
        );
      }
      from = cameFrom;
      const { seen } = plan;
      to = {
        target: onPlan(seen.middle.x, seen.middle.y, PANEL_SURFACE_Z),
        yaw: 0,
        pitch: 0,
        distance: FAR_MM,
        fov: THREE.MathUtils.radToDeg(2 * Math.atan(seen.height / 2 / FAR_MM)),
      };
      const centre = onPlan(middle.x, middle.y);
      flat.setFromCenterAndSize(centre, new THREE.Vector3(2 * WIDE, plan.extent.height, 2 * LIT_DEPTH));
      everything.copy(bounds).applyMatrix4(stands).union(flat);
      key.onto.copy(centre).applyMatrix4(toRack);
      key.from
        .copy(centre)
        .add(new THREE.Vector3(KEY.across, KEY.up, KEY.ahead))
        .applyMatrix4(toRack);
    },
    show(progress) {
      cables.pass(progress > 0 && progress < 1);
      if (progress > 0 && !director.busy()) director.show('takeover', layout, false);
      director.hold('takeover', progress);
      director.step(0);
      updateMatrices();
      const part = glide(progress);
      lit.room = 1 - part;
      place.light = 1 + (LIT.signals - 1) * part;
      const closing = THREE.MathUtils.smoothstep(part, CLOSES_FROM, 1);
      box.min.lerpVectors(everything.min, flat.min, closing);
      box.max.lerpVectors(everything.max, flat.max, closing);
      box.getCenter(place.center);
      box.getSize(place.half).multiplyScalar(0.5);
      place.soft = mix(REACH, LIT_EDGE, closing);
      key.part = part;
      if (from && to) rig.setPose(progress >= 1 ? to : progress <= 0 ? from : throughLens(from, to, part));
      if (progress <= 0) {
        if (drawn) cables.rest();
        drawn = false;
        return;
      }
      drawn = true;
      for (const cable of cables.all()) {
        cables.draw(cable, part);
        if (fading.has(cable.id)) cable.puppet.fade(Math.max(0, 1 - 2 * part));
      }
    },
    light: () => lit,
    keyLight: () => key,
  };
}

const target = new THREE.Vector3(),
  mix = (a: number, b: number, part: number) => a + (b - a) * part;

/** Between two views, by how much of the world they show and how long their lenses are. What is looked at keeps its size. */
function throughLens(from: CameraPose, to: CameraPose, part: number): CameraPose {
  const lens = (pose: CameraPose) => Math.log(Math.tan(THREE.MathUtils.degToRad(pose.fov / 2))),
    shown = (pose: CameraPose) => lens(pose) + Math.log(pose.distance);
  const tan = Math.exp(mix(lens(from), lens(to), part));
  return {
    target: target.lerpVectors(from.target, to.target, part),
    yaw: mix(from.yaw - Math.round(from.yaw / (2 * Math.PI)) * 2 * Math.PI, to.yaw, part),
    pitch: mix(from.pitch, to.pitch, part),
    distance: Math.exp(mix(shown(from), shown(to), part)) / tan,
    fov: THREE.MathUtils.radToDeg(2 * Math.atan(tan)),
  };
}
