import * as THREE from 'three';
import type { Gear } from '../../generated/contracts.ts';
import type { DeskCableView, ThingView, Values } from '../../views/desk.ts';
import { LIT } from '../../design/scene.ts';
import { yawOf } from '../../model/desk/place.ts';
import type { LitPlace } from '../attention.ts';
import { DRAW_ORDER } from '../drawOrder.ts';
import { buildGearSide } from '../gear/object.ts';
import { standOf } from '../gear/body.ts';
import { createHardwareBatches } from '../hardwareBatches.ts';
import { PANEL_SURFACE_Z } from '../hardwareParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { backJacks, jackAt, type BackJack } from './backJacks.ts';
import type { DeskLibraries } from './libraries.ts';
import { FITS } from './footprint.ts';
import { createEased } from './motion.ts';

const PLATE_MM = 1.6,
  STUB_MM = 17;

/** The corners of a device's back once it is folded up, in the desk's millimetres. */
export function backCorners({ gear: { body, size }, place }: ThingView & { kind: 'gear' }): THREE.Vector3[] {
  const { topY, backZ } = standOf(body, size.depthMm),
    turned = new THREE.Matrix4().makeRotationY(yawOf(place.turn)).setPosition(place.x, 0, place.z);
  return [-1, 1].flatMap(side =>
    [topY, topY + body.heightMm].map(y => new THREE.Vector3((side * body.widthMm) / 2, y, backZ).applyMatrix4(turned)),
  );
}

type Plugged = { cables: readonly DeskCableView[]; skipped: string | null; invites(port: string): boolean };

/**
 * The back of one device, folded up behind it so that it can be patched from the front: every jack stands straight above
 * its real place. It lies flat at 0 and stands upright at 1.
 */
export function createFlap(libraries: DeskLibraries, thing: string, gear: Gear, values: Values) {
  const { body } = gear,
    { topY, backZ } = standOf(body, gear.size.depthMm);
  const object = new THREE.Group(),
    hinge = new THREE.Group(),
    marks = new THREE.Group(),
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
  hinge.add(plate, side.group, marks);
  batches.set(thing, side.group, side.parts);

  const stub = new THREE.CylinderGeometry(1, 1, 1, 20).rotateX(Math.PI / 2),
    ring = new THREE.RingGeometry(0.8, 1, 32),
    ringPaint = new THREE.MeshBasicMaterial({ color: FITS, transparent: true, depthWrite: false }),
    stubPaints = new Map<string, THREE.Material>();
  let jacks: BackJack[] = [],
    marked = '';

  const mark = ({ cables, skipped, invites }: Plugged) => {
    jacks = backJacks(side.definition, body.widthMm, thing, cables, skipped);
    const ringed = jacks.map(jack => !jack.plug && invites(jack.port.id)),
      key = JSON.stringify(jacks.map((jack, index) => [jack.plug?.color, ringed[index]]));
    if (key === marked) return;
    marked = key;
    marks.clear();
    jacks.forEach((jack, index) => {
      if (jack.plug) {
        const color = jack.plug.color;
        let material = stubPaints.get(color);
        if (!material) stubPaints.set(color, (material = standard({ color, roughness: 0.45, metalness: 0 })));
        const plug = new THREE.Mesh(stub, material);
        plug.scale.set(jack.radius * 0.7, jack.radius * 0.7, STUB_MM);
        plug.position.set(jack.x, jack.y, STUB_MM / 2);
        marks.add(plug);
      } else if (ringed[index]) {
        const halo = new THREE.Mesh(ring, ringPaint);
        halo.scale.setScalar(jack.radius + 1);
        halo.position.set(jack.x, jack.y, 3);
        halo.renderOrder = DRAW_ORDER.highlight;
        marks.add(halo);
      }
    });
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
    get down() {
      return fold.there && fold.value === 0;
    },
    /** Stands where its device stands. */
    place({ place }: ThingView) {
      object.position.set(place.x, 0, place.z);
      object.rotation.y = yawOf(place.turn);
    },
    mark,
    /** The raised back as something to be lit: while patching it is what the user reads. */
    lit: (): LitPlace => ({
      key: object.name,
      object: hinge,
      center: new THREE.Vector3(0, body.heightMm / 2, 0),
      half: new THREE.Vector3(body.widthMm / 2, body.heightMm / 2, STUB_MM),
      light: LIT.carried,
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
    /** The jack or plug the pointer is on. `ray` is in the world. */
    pick(ray: THREE.Ray) {
      if (fold.value < 0.5) return null;
      local.copy(ray).applyMatrix4(into.copy(hinge.matrixWorld).invert());
      if (!local.intersectPlane(front, hit)) return null;
      const jack = jackAt(jacks, hit.x, hit.y);
      if (!jack) return null;
      const distance = hit.applyMatrix4(hinge.matrixWorld).distanceTo(ray.origin);
      return { distance, jack };
    },
    dispose() {
      batches.dispose();
      side.dispose();
      plate.geometry.dispose();
      for (const material of [paint, ringPaint, ...stubPaints.values()]) material.dispose();
      stub.dispose();
      ring.dispose();
    },
  };
}
