import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { buildCactus } from './cactus.ts';
import { buildDesk } from './desk.ts';
import { buildFixtures } from './fixtures.ts';
import { buildHeadphones } from './headphones.ts';
import { buildPlants } from './plants.ts';
import { buildRoom } from './room.ts';
import { createRoomFade } from './roomFade.ts';
import { buildRug } from './rug.ts';
import { buildSpeakers } from './speakers.ts';
import type { SceneryPiece } from './sceneryParts.ts';
import type { StudioAssets } from './studioAssets.ts';
import { litAtTheWalls } from './wallLamps.ts';
import { buildWallPictures } from './wallPictures.ts';

export type Studio = {
  object: THREE.Group;
  /** Moves everything to where the layout puts it now. */
  arrange(layout: WorkspaceLayout): void;
  prepareCapture(active: boolean): void;
  /** Leaves it out of the picture where it is too dark to be seen. Its lamps and its shadows stay as they are. */
  inPicture(seen: boolean): void;
  /**
   * Fades what of the room covers a rack or device as this camera sees it; without one, nothing does. `now` is the time,
   * or null for no easing. Returns which speakers are out of the picture and whether anything is still on its way.
   */
  /** Returns which speakers are out of the picture. */
  look(view: { camera: THREE.Camera; now: number | null } | null): { gone: boolean[]; moving: boolean };
  /** Until the next look, everything that can fade is see-through. */
  fadeAll(): void;
  dispose(): void;
};

/** Cameras see layer 0 only. */
const SEEN = 0,
  UNSEEN = 1;

/** What stands close enough to the walls to be lit by their lamps. */
const AT_THE_WALLS = [
  'studio-room',
  'studio-rug',
  'studio-plants',
  'studio-fixtures',
  'studio-poster',
  'studio-wall-pictures',
];

/** The whole set around the rack, piece by piece. It is decoration only: nothing here sits on the picking layer. */
export function* buildStudio(layout: WorkspaceLayout, assets: StudioAssets): Generator<void, Studio> {
  const object = new THREE.Group();
  object.name = 'studio';
  const pieces: SceneryPiece[] = [];
  const add = <Piece extends SceneryPiece>(item: Piece) => {
    object.add(item.object);
    pieces.push(item);
    return item;
  };
  for (const build of [buildRoom, buildDesk, buildRug]) {
    add(build(layout, assets));
    yield;
  }
  const speakers = add(buildSpeakers(layout));
  yield;
  for (const build of [buildPlants, buildCactus, buildHeadphones]) {
    add(build(layout, assets));
    yield;
  }
  add(buildWallPictures(layout, assets));
  const fixtures = add(buildFixtures(layout));
  const lightWalls = () => {
    for (const item of pieces) if (AT_THE_WALLS.includes(item.object.name)) litAtTheWalls(item.object);
  };
  lightWalls();
  const fade = createRoomFade();
  let current = layout;
  return {
    object,
    arrange(next) {
      current = next;
      for (const item of pieces) item.arrange(next);
      lightWalls();
      // What was built anew has yet to be put in or left out of the picture.
      object.userData.layer = undefined;
    },
    prepareCapture: fixtures.prepareCapture,
    look(view) {
      const moving = !!view && fade.see(object, current, view.camera, view.now);
      if (!view) fade.clear(object);
      return { gone: speakers.gone(), moving };
    },
    fadeAll: () => fade.half(object),
    inPicture(seen) {
      const layer = seen ? SEEN : UNSEEN;
      if (object.userData.layer === layer) return;
      object.userData.layer = layer;
      object.traverse(child => {
        if (child instanceof THREE.Mesh) child.layers.set(layer);
      });
    },
    dispose() {
      fade.dispose();
      for (const item of pieces) item.dispose();
    },
  };
}
