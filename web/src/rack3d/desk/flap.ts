import * as THREE from 'three';
import type { Gear } from '../../generated/contracts.ts';
import type { DeskCableView, DeskTarget, ThingView, Values } from '../../views/desk.ts';
import { yawOf } from '../../model/desk/place.ts';
import type { LitPlace } from '../attention.ts';
import { DRAW_ORDER } from '../drawOrder.ts';
import { buildGearSide } from '../gear/object.ts';
import { standOf } from '../gear/body.ts';
import { createHardwareBatches } from '../hardwareBatches.ts';
import { PANEL_SURFACE_Z } from '../hardwareParts.ts';
import { standard } from '../surfaceMaterial.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { collectSiteAnchors } from '../moduleLayer.ts';
import { panelSize } from '../faceplates.ts';
import type { PickPanel } from '../picker.ts';
import { backJacks, jackAt, type BackJack } from './backJacks.ts';
import type { DeskLibraries } from './libraries.ts';
import { createEased } from './motion.ts';

const PLATE_MM = 1.6,
  /** How far in front of the back its plugs reach, which the light has to take in. */
  PLUG_REACH_MM = 17;

type Plugged = { cables: readonly DeskCableView[]; skipped: string | null };

/** The backs that are folded out just now, whoever folded them, as far as a cable is concerned. */
export type Backs = {
  /** The jack or plug of such a back that the pointer is on. `ray` is in the world, `reach` its slop per millimetre. */
  pick(ray: THREE.Ray, reach: number): { distance: number; target: DeskTarget } | null;
  /** Their fronts. */
  panels(): PickPanel[];
  /** Where their jacks are now. They hold for their devices' resting ones. */
  collectAnchors(anchors: Map<string, CableAnchor>): void;
};

/** The backs of several as one. */
export const allBacks = (...sources: readonly Backs[]): Backs => ({
  pick: (ray, reach) =>
    sources.flatMap(source => source.pick(ray, reach) ?? []).sort((a, b) => a.distance - b.distance)[0] ?? null,
  panels: () => sources.flatMap(source => source.panels()),
  collectAnchors(anchors) {
    for (const source of sources) source.collectAnchors(anchors);
  },
});

/** The nearest jack or plug of these backs on the ray. One counts once it has come up as far as `from`. */
export function pickBack(
  flaps: Iterable<readonly [string, Flap]>,
  ray: THREE.Ray,
  reach: number,
  from: number,
): ReturnType<Backs['pick']> {
  let best: ReturnType<Backs['pick']> = null;
  for (const [thing, flap] of flaps) {
    const found = flap.pick(ray, reach, from);
    if (!found || (best && best.distance <= found.distance)) continue;
    const { plug, port } = found.jack;
    best = {
      distance: found.distance,
      target: plug ? { on: 'plug', cable: plug.cable, side: plug.side } : { on: 'jack', thing, id: port.id },
    };
  }
  return best;
}

/**
 * The back of one device, folded up behind it so that it can be patched from the front: every jack stands straight above
 * its real place. It lies flat at 0 and stands upright at 1.
 */
export function createFlap(libraries: DeskLibraries, thing: string, gear: Gear, values: Values) {
  const { body } = gear,
    { topY, backZ } = standOf(gear);
  const object = new THREE.Group(),
    hinge = new THREE.Group(),
    batches = createHardwareBatches(libraries.shapes, libraries.surfaces);
  object.name = `desk-back:${thing}`;
  hinge.position.set(0, topY, backZ);
  // Its parts are placed in the world already.
  batches.object.matrixWorldAutoUpdate = false;
  object.add(hinge, batches.object);

  const side = buildGearSide(libraries.kit, gear, 'raised', values);
  side.group.position.set(-body.widthMm / 2, body.heightMm, -PANEL_SURFACE_Z);
  const paint = standard({ color: body.color, roughness: 0.5, metalness: body.finish === 'metal' ? 1 : 0 }),
    plate = new THREE.Mesh(new THREE.BoxGeometry(body.widthMm, body.heightMm, PLATE_MM), paint);
  plate.position.set(0, body.heightMm / 2, -PLATE_MM / 2 - 0.05);
  plate.renderOrder = DRAW_ORDER.blank;
  hinge.add(plate, side.group);
  batches.set(thing, side.group, side.parts);

  const panel: PickPanel = {
    instanceId: thing,
    object: side.group,
    ...panelSize(side.definition),
    sites: side.sites,
    outlines: side.outlines,
    movable: false,
  };
  let jacks: BackJack[] = [];
  const mark = ({ cables, skipped }: Plugged) => {
    jacks = backJacks(side.definition, body.widthMm, thing, cables, skipped);
  };

  const fold = createEased(55, 0.002),
    local = new THREE.Ray(),
    into = new THREE.Matrix4(),
    front = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
    hit = new THREE.Vector3();
  const pose = () => {
    hinge.rotation.x = (fold.value - 1) * (Math.PI / 2);
    object.updateMatrixWorld(true);
    batches.sync();
  };

  return {
    object,
    values,
    /** Its front, for what is shown on its jacks. */
    panel,
    /** How far it has come up, from 0 to 1. */
    get up() {
      return fold.value;
    },
    /** Where its jacks are now, for the plugs and cables that are in them. */
    collectAnchors(anchors: Map<string, CableAnchor>) {
      collectSiteAnchors(anchors, thing, side.group, side.sites);
    },
    /** Where this jack is once the back stands, however far it has come up. Null if it does not come up or has no such jack. */
    risen(port: string): CableAnchor | null {
      const site = side.sites.find(({ kind, id }) => kind === 'port' && id === port);
      if (!site || site.kind !== 'port' || !fold.aimed) return null;
      side.group.updateMatrix();
      const upright = new THREE.Matrix4()
        .makeTranslation(hinge.position)
        .premultiply(object.matrixWorld)
        .multiply(side.group.matrix);
      return {
        position: new THREE.Vector3(site.x, site.y, site.seat).applyMatrix4(upright),
        normal: new THREE.Vector3(0, 0, 1).transformDirection(upright),
      };
    },
    /** Neither coming up nor going down. */
    get still() {
      return fold.there;
    },
    get down() {
      return fold.there && fold.value === 0;
    },
    /** Stands where its device stands. */
    place({ place }: ThingView) {
      object.position.set(place.x, 0, place.z);
      object.rotation.y = yawOf(place.turn);
    },
    mark,
    /** The raised back as something to be lit. */
    lit: (light: number): LitPlace => ({
      key: object.name,
      object: hinge,
      center: new THREE.Vector3(0, body.heightMm / 2, 0),
      half: new THREE.Vector3(body.widthMm / 2, body.heightMm / 2, PLUG_REACH_MM),
      light,
    }),
    raise(up: boolean, moves: boolean) {
      fold.aim(up ? 1 : 0, moves);
      pose();
    },
    /** True while it is folding. */
    step(ms: number) {
      if (fold.there) return false;
      fold.step(ms);
      pose();
      return true;
    },
    /**
     * The jack or plug the pointer is on, once the back has come up as far as `from`. `ray` is in the world, `reach` its
     * slop per millimetre of distance.
     */
    pick(ray: THREE.Ray, reach: number, from: number) {
      if (fold.value < from) return null;
      local.copy(ray).applyMatrix4(into.copy(hinge.matrixWorld).invert());
      if (!local.intersectPlane(front, hit)) return null;
      const { x, y } = hit,
        distance = hit.applyMatrix4(hinge.matrixWorld).distanceTo(ray.origin),
        jack = jackAt(jacks, x, y, reach * distance);
      return jack && { distance, jack };
    },
    dispose() {
      batches.dispose();
      side.dispose();
      plate.geometry.dispose();
      paint.dispose();
    },
  };
}

export type Flap = ReturnType<typeof createFlap>;
