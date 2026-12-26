import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { baked, disposeMeshes, type SceneryPiece } from './sceneryParts.ts';
import { createFrameFinishes, framed, printPaper, type PrintSize } from './wallFrame.ts';
import { wallSpots } from './wallSpots.ts';
import { NARROW } from './poster.ts';
import { litAtTheWalls } from './wallLamps.ts';

/** The group that holds the user's own pictures, so that what they publish can leave them out. */
export const OWN_PICTURES = 'studio-own-pictures';

/** A portrait poster of 61 x 91 cm fills it; every picture is fitted inside. */
const LARGEST = { width: 610, height: 915 };

const fitted = ({ width, height }: PrintSize): PrintSize => {
  const scale = Math.min(LARGEST.width / width, LARGEST.height / height);
  return { width: width * scale, height: height * scale };
};

export type WallPictures = SceneryPiece & {
  /** Hangs them where a picture of this aspect has room for them. Returns whether any moved. */
  shape(aspect: number): boolean;
};

/** The user's own pictures, framed, on the free stretches of wall. */
export function buildWallPictures(layout: WorkspaceLayout, assets: StudioAssets): WallPictures {
  const object = new THREE.Group();
  object.name = 'studio-wall-pictures';
  const own = new THREE.Group();
  own.name = OWN_PICTURES;
  object.add(own);
  const finishes = createFrameFinishes();
  /** By the spot each hangs on. */
  const hung: THREE.Group[] = [];
  let current = layout,
    narrow = false;

  const place = () => {
    const spots = wallSpots(current, narrow);
    hung.forEach((frame, index) => {
      const { x, y, z, turn } = spots[index]!;
      frame.position.set(x, y, z);
      frame.rotation.y = turn;
    });
  };
  const hang = (spot: number, map: THREE.Texture, size: PrintSize) => {
    const frame = new THREE.Group();
    frame.add(framed(printPaper(map), size, finishes));
    baked(frame);
    litAtTheWalls(frame);
    hung[spot] = frame;
    own.add(frame);
    place();
  };

  assets.ownPictures((texture, size, index) => hang(index, texture, fitted(size)));

  return {
    object,
    arrange(next) {
      current = next;
      place();
    },
    shape(aspect) {
      if (narrow === aspect < NARROW) return false;
      narrow = aspect < NARROW;
      place();
      return hung.length > 0;
    },
    dispose: () => disposeMeshes(object),
  };
}
