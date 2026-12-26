import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { baked, disposeMeshes, type SceneryPiece } from './sceneryParts.ts';
import { createFrameFinishes, framed, printPaper } from './wallFrame.ts';
import { frameSize, type PrintSize } from './frameSizes.ts';
import { likeness, samePicture, type Likeness } from './pictureLikeness.ts';
import { wallRow, type Hung } from './wallRow.ts';
import { ABOVE_THE_CASE, NARROW } from './poster.ts';
import { litAtTheWalls } from './wallLamps.ts';

/** The group that holds the user's own pictures, so that what they publish can leave them out. */
export const OWN_PICTURES = 'studio-own-pictures';

/** A portrait poster of 61 x 91 cm fills this; a picture without a size of its own is fitted inside. */
const LARGEST = { width: 610, height: 915 };

const printSize = ({ width, height }: PrintSize, wanted?: number): PrintSize => {
  const scale = wanted ? wanted / width : Math.min(LARGEST.width / width, LARGEST.height / height);
  return { width: width * scale, height: height * scale };
};

type Picture = Hung & { frame: THREE.Group; name: string; own: boolean; seen: Likeness };

export type WallPictures = SceneryPiece & {
  /** Keeps them on the line of the poster beside the rack in a picture of this aspect. Returns whether any moved. */
  shape(aspect: number): boolean;
};

/**
 * A wall is not seen from behind, and neither is what hangs on it: it would float before the room once the camera is
 * past the wall. The frame stands on the wall and faces +Z.
 */
function hiddenFromBehind(frame: THREE.Group) {
  const out = new THREE.Vector3(),
    from = new THREE.Vector3();
  frame.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    child.onBeforeRender = (_renderer, _scene, camera) => {
      out.set(0, 0, 1).applyQuaternion(frame.quaternion);
      const behind = from.copy(camera.position).sub(frame.position).dot(out) < 0;
      child.geometry.setDrawRange(0, behind ? 0 : Infinity);
    };
  });
}

/** The pictures of a list and of the user's folder, framed on the side walls, each under its picture light. */
export function buildWallPictures(layout: WorkspaceLayout, assets: StudioAssets): WallPictures {
  const object = new THREE.Group();
  object.name = 'studio-wall-pictures';
  const own = new THREE.Group();
  own.name = OWN_PICTURES;
  object.add(own);
  const finishes = createFrameFinishes();
  /** By their place in the order. */
  const hung: Picture[] = [],
    leftOff = new Set<string>();
  let current = layout,
    narrow = false;

  const place = () => {
    const arrived = hung.filter(Boolean);
    // A picture the user keeps that the list shows already hangs only once.
    const shown = arrived.filter(
      (picture, index) => !picture.own || !arrived.slice(0, index).some(other => samePicture(other.seen, picture.seen)),
    );
    const spots = wallRow(current, shown, narrow ? ABOVE_THE_CASE : undefined);
    for (const picture of arrived) {
      const spot = spots[shown.indexOf(picture)];
      picture.frame.visible = !!spot;
      if (!spot) continue;
      picture.frame.position.set(spot.x, spot.y, spot.z);
      picture.frame.rotation.y = spot.turn;
    }
    // Said once all have arrived, as what comes later may move what is there.
    if (hung.length && arrived.length === total)
      shown.forEach(({ name }, index) => {
        if (spots[index] || leftOff.has(name)) return;
        leftOff.add(name);
        console.info(`No room on the walls for ${name}.`);
      });
  };
  let total = 0;

  assets.wallPictures((map, pixels, picture, index, count) => {
    total = count;
    const size = printSize(pixels, picture.width);
    const frame = new THREE.Group();
    frame.add(framed(printPaper(map, true), size, finishes, true));
    baked(frame);
    litAtTheWalls(frame);
    hiddenFromBehind(frame);
    hung[index] = {
      frame,
      own: picture.own,
      name: picture.name,
      seen: likeness(pixels),
      width: frameSize(size).width,
      wall: picture.wall ?? 'right',
      group: picture.group,
    };
    (picture.own ? own : object).add(frame);
    place();
  });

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
