import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { baked, disposeMeshes, type SceneryPiece } from './sceneryParts.ts';
import { createFrameFinishes, framed, printPaper } from './wallFrame.ts';
import { frameSize, type PrintSize } from './frameSizes.ts';
import { likeness, samePicture, type Likeness } from './pictureLikeness.ts';
import { ALONE, FRONT_GROUP, PAIR_HEIGHT, wallRow, type Hung } from './wallRow.ts';
import { listedInGroup } from '../../backend/wallPictures.ts';
import { litAtTheWalls } from './wallLamps.ts';

/** The group that holds the user's own pictures, so that what they publish can leave them out. */
export const OWN_PICTURES = 'studio-own-pictures';

/** A portrait poster of 61 x 91 cm fills this; a picture without a size of its own is fitted inside. */
const LARGEST = { width: 610, height: 915 };

const printSize = ({ width, height }: PrintSize, wanted?: number): PrintSize => {
  const scale = wanted ? wanted / width : Math.min(LARGEST.width / width, LARGEST.height / height);
  return { width: width * scale, height: height * scale };
};

type Picture = Hung & { frame: THREE.Group; name: string; own: boolean; seen?: Likeness };

export type WallPictures = SceneryPiece & {
  /** Hangs them for a picture of this aspect. Returns whether any moved. */
  shape(aspect: number): boolean;
};

/** A print of this height, its width by its proportions. */
const ofHeight = ({ width, height }: PrintSize, wanted: number): PrintSize => ({
  width: (width / height) * wanted,
  height: wanted,
});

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

/** The poster of the first show, and the pictures of a list and of the user's folder, framed on the walls. */
export function buildWallPictures(layout: WorkspaceLayout, assets: StudioAssets): WallPictures {
  const object = new THREE.Group();
  object.name = 'studio-wall-pictures';
  const own = new THREE.Group();
  own.name = OWN_PICTURES;
  object.add(own);
  const finishes = createFrameFinishes();
  /** By their place in the order; the poster of the first show is the first. */
  const hung: Picture[] = [],
    leftOff = new Set<string>();
  let current = layout,
    narrow = false,
    total = 1;
  // With others of its group beside it, it and they are smaller.
  const paired = listedInGroup(FRONT_GROUP);

  const place = () => {
    const arrived = hung.filter(Boolean);
    // A picture the user keeps that the list shows already hangs only once.
    const shown = arrived.filter(
      (picture, index) =>
        !picture.own ||
        !arrived.slice(0, index).some(other => other.seen && picture.seen && samePicture(other.seen, picture.seen)),
    );
    const spots = wallRow(current, shown, narrow);
    for (const picture of arrived) {
      const spot = spots[shown.indexOf(picture)];
      picture.frame.visible = !!spot;
      if (!spot) continue;
      picture.frame.position.set(spot.x, spot.y, spot.z);
      picture.frame.rotation.y = spot.turn;
    }
    // Said once all have arrived, as what comes later may move what is there.
    if (arrived.length === total)
      shown.forEach(({ name }, index) => {
        if (spots[index] || leftOff.has(name)) return;
        leftOff.add(name);
        console.info(`No room on the walls for ${name}.`);
      });
  };

  const hang = (
    index: number,
    map: THREE.Texture,
    size: PrintSize,
    picture: Pick<Picture, 'name' | 'own' | 'seen' | 'wall' | 'group'>,
  ) => {
    const frame = new THREE.Group();
    frame.add(framed(printPaper(map, true), size, finishes, true));
    baked(frame);
    litAtTheWalls(frame);
    hiddenFromBehind(frame);
    hung[index] = { ...picture, frame, width: frameSize(size).width };
    (picture.own ? own : object).add(frame);
    place();
  };

  hang(0, assets.texture('poster', 'color', { width: 1 }), paired ? ofHeight(ALONE, PAIR_HEIGHT) : ALONE, {
    name: 'the poster of the first show',
    own: false,
    wall: 'right',
    group: FRONT_GROUP,
  });
  assets.wallPictures((map, pixels, picture, index, count) => {
    total = count + 1;
    hang(
      index + 1,
      map,
      picture.group === FRONT_GROUP ? ofHeight(pixels, PAIR_HEIGHT) : printSize(pixels, picture.width),
      {
        name: picture.name,
        own: picture.own,
        seen: likeness(pixels),
        wall: picture.wall ?? 'right',
        group: picture.group,
      },
    );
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
      return true;
    },
    dispose: () => disposeMeshes(object),
  };
}

/** A picture narrower than this has no room beside the rack, so the line runs above it. */
const NARROW = 1.25;
