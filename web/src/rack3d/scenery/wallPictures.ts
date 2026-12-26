import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { baked, disposeMeshes, type SceneryPiece } from './sceneryParts.ts';
import { createFrameFinishes, framed, printPaper } from './wallFrame.ts';
import { frameSize, type PrintSize } from './frameSizes.ts';
import { wallRow, type Hung } from './wallRow.ts';
import { litAtTheWalls } from './wallLamps.ts';

/** The group that holds the user's own pictures, so that what they publish can leave them out. */
export const OWN_PICTURES = 'studio-own-pictures';

/** A portrait poster of 61 x 91 cm fills this; a picture without a size of its own is fitted inside. */
const LARGEST = { width: 610, height: 915 };

const printSize = ({ width, height }: PrintSize, wanted?: number): PrintSize => {
  const scale = wanted ? wanted / width : Math.min(LARGEST.width / width, LARGEST.height / height);
  return { width: width * scale, height: height * scale };
};

/** The pictures of a list and of the user's folder, framed on the side walls, each under its picture light. */
export function buildWallPictures(layout: WorkspaceLayout, assets: StudioAssets): SceneryPiece {
  const object = new THREE.Group();
  object.name = 'studio-wall-pictures';
  const own = new THREE.Group();
  own.name = OWN_PICTURES;
  object.add(own);
  const finishes = createFrameFinishes();
  /** By their place in the order. */
  const hung: (Hung & { frame: THREE.Group })[] = [];
  let current = layout;

  const place = () => {
    // One still on its way keeps the most room it could need.
    const frames = Array.from(hung, one => one ?? { width: frameSize(LARGEST).width, wall: 'right' as const });
    wallRow(current, frames).forEach((spot, index) => {
      const frame = hung[index]?.frame;
      if (!frame) return;
      frame.visible = !!spot;
      if (!spot) return;
      frame.position.set(spot.x, spot.y, spot.z);
      frame.rotation.y = spot.turn;
    });
  };

  assets.wallPictures((map, pixels, picture, index) => {
    const size = printSize(pixels, picture.width);
    const frame = new THREE.Group();
    frame.add(framed(printPaper(map, true), size, finishes, true));
    baked(frame);
    litAtTheWalls(frame);
    hung[index] = { frame, width: frameSize(size).width, wall: picture.wall ?? 'right' };
    (picture.own ? own : object).add(frame);
    place();
  });

  return {
    object,
    arrange(next) {
      current = next;
      place();
    },
    dispose: () => disposeMeshes(object),
  };
}
