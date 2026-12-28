/**
 * The whole body of each thing beside the rack at hand, for the pointer: whichever side of it is seen, it is that thing.
 */
import * as THREE from 'three';
import type { StudioBody } from './deskStudio.ts';
import type { DeskThings, Standing } from './deskThings.ts';

/** A box is small and low; so far beside it still means it, or the pointer's own slop if that is more. */
const SLOP_MM = 8;

export type BodyHit = { thing: string; distance: number };

/** The body of a device is the box of its size, its knobs and jacks included, a little generous all round. */
function gearBody({ unit }: Standing, ray: THREE.Ray, slop: number, scratch: Scratch): number {
  const { minX, maxX, minZ, maxZ } = unit.outline(),
    { min, max } = unit.footprint().case;
  scratch.box.min.set(minX, 0, minZ);
  scratch.box.max.set(maxX, max.y - min.y, maxZ);
  scratch.box.expandByScalar(slop);
  scratch.ray.copy(ray).applyMatrix4(scratch.into.copy(unit.object.matrixWorld).invert());
  return boxHit(scratch);
}

/** How far off `scratch.ray` meets `scratch.box`. */
const boxHit = ({ ray, box, hit }: Scratch): number =>
  ray.intersectBox(box, hit) ? ray.origin.distanceTo(hit) : Infinity;

type Scratch = { box: THREE.Box3; ray: THREE.Ray; into: THREE.Matrix4; hit: THREE.Vector3 };

export function createThingBodies(things: DeskThings, studio: () => readonly StudioBody[]) {
  const scratch: Scratch = {
    box: new THREE.Box3(),
    ray: new THREE.Ray(),
    into: new THREE.Matrix4(),
    hit: new THREE.Vector3(),
  };
  const meets = new THREE.Raycaster();
  // Scenery that is left out of the picture for the dark is on another layer and still stands there.
  meets.layers.enableAll();
  /** A case is what it looks like, lid, cheeks and feet, so that what is beside it can be reached past it. */
  let cases = new Map<Standing, ReturnType<Standing['unit']['blockers']>>();
  return {
    /** The things stand elsewhere or are others now. */
    refresh() {
      const hand = things.hand();
      cases = new Map(
        things
          .standing()
          .flatMap(item => (item.kind === 'rack' && item.unit !== hand ? [[item, item.unit.blockers()]] : [])),
      );
    },
    /** The nearest body the ray meets, or null. `slopMm` is how far off the pointer may be there. */
    hit(ray: THREE.Ray, slopMm: (distance: number) => number): BodyHit | null {
      let best: BodyHit | null = null;
      for (const item of things.standing()) {
        if (!item.id) continue;
        let distance = Infinity;
        if (item.kind === 'gear') {
          const away = ray.origin.distanceTo(item.unit.object.position);
          distance = gearBody(item, ray, Math.max(SLOP_MM, slopMm(away)), scratch);
        } else for (const blocker of cases.get(item) ?? []) distance = Math.min(distance, blocker(ray));
        if (distance < (best?.distance ?? Infinity)) best = { thing: item.id, distance };
      }
      // Its leaves and arms, not a box around them, so that what stands behind a gap is reached.
      meets.ray.copy(ray);
      for (const { thing, body } of studio()) {
        let distance = Infinity;
        if (body instanceof THREE.Box3) {
          const slop = Math.max(SLOP_MM, slopMm(body.distanceToPoint(ray.origin)));
          scratch.box.copy(body).expandByScalar(slop);
          scratch.ray.copy(ray);
          distance = boxHit(scratch);
        } else if (body) distance = meets.intersectObject(body)[0]?.distance ?? Infinity;
        if (distance < (best?.distance ?? Infinity)) best = { thing, distance };
      }
      return best;
    },
  };
}
export type ThingBodies = ReturnType<typeof createThingBodies>;
