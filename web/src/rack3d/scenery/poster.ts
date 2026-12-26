import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { disposeMeshes, mesh, shapedPiece, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

/** A 50 x 70 cm sheet, the largest that fits between rack and speaker in the first view. */
const PRINT = { width: 500, height: 707 };
const MOUNT = 28;
const RAIL = { width: 18, depth: 34 };
/** In front of the absorbers on the back wall. */
const ON_THE_PANELS = 64;
/** Higher than this above the floor, a case takes the poster up with it. */
const USUAL_CASE_TOP = 1300;
/** Where the speakers stand beside a case of the usual width. */
const USUAL_SPEAKER_X = 700;
/** A picture narrower than this has no room beside the rack, so the poster hangs above it. */
export const NARROW = 1.25;

export type Poster = SceneryPiece & {
  /** Hangs it where a picture of this aspect has it in sight. Returns whether it moved. */
  shape(aspect: number): boolean;
};

/** The poster of a first show, framed in thin black metal on the back wall. */
export function buildPoster(layout: WorkspaceLayout, assets: StudioAssets): Poster {
  const print = assets.texture('poster', 'color', { width: 1 });
  // Toned down, so that white paper on a dark wall does not draw the eye off the rack.
  const paper = standard({ map: print, color: 0x9d988f, roughness: 0.85 });
  const mount = standard({ color: 0x8f8b83, roughness: 0.95 });
  const metal = standard({ color: 0x101112, metalness: 0.6, roughness: 0.42 });
  let narrow = false,
    current = layout;

  const spot = ({ room, floorY, caseTop, clearOfTall }: WorkspaceLayout): [number, number, number] => [
    // Beside a wider case it moves out twice as far as the case takes the speaker, or that would cover its edge.
    narrow ? -clearOfTall : clearOfTall * 2 - USUAL_SPEAKER_X,
    floorY + (narrow ? 1450 : 1050) + Math.max(0, caseTop - floorY - USUAL_CASE_TOP),
    room.minZ + ON_THE_PANELS,
  ];

  const piece = shapedPiece('studio-poster', layout, {
    form: () => [],
    anchor: spot,
    build(next) {
      const object = new THREE.Group(),
        hung = new THREE.Group();
      object.add(hung);
      hung.position.set(...spot(next));
      const width = PRINT.width + MOUNT * 2,
        height = PRINT.height + MOUNT * 2;
      const sheet = (w: number, h: number, material: THREE.Material, z: number) =>
        hung.add(mesh(new THREE.PlaneGeometry(w, h), material, { position: [0, 0, z], castShadow: false }));
      sheet(width, height, mount, 8);
      sheet(PRINT.width, PRINT.height, paper, 9);
      const rail = (w: number, h: number, x: number, y: number) =>
        hung.add(mesh(new THREE.BoxGeometry(w, h, RAIL.depth), metal, { position: [x, y, RAIL.depth / 2] }));
      for (const side of [-1, 1]) {
        rail(width + RAIL.width * 2, RAIL.width, 0, (side * (height + RAIL.width)) / 2);
        rail(RAIL.width, height, (side * (width + RAIL.width)) / 2, 0);
      }
      return object;
    },
  });

  const arrange = (next: WorkspaceLayout) => piece.arrange((current = next));
  return {
    object: piece.object,
    arrange,
    shape(aspect) {
      if (narrow === aspect < NARROW) return false;
      narrow = aspect < NARROW;
      arrange(current);
      return true;
    },
    dispose: () => disposeMeshes(piece.object),
  };
}
