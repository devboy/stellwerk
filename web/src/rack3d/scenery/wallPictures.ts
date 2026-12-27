import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { baked, disposeMeshes, type SceneryPiece } from './sceneryParts.ts';
import { createFrameFinishes, framed, printPaper } from './wallFrame.ts';
import { frameSize, type PrintSize } from './frameSizes.ts';
import { fades } from './roomFade.ts';
import { likeness, samePicture, type Likeness } from './pictureLikeness.ts';
import { ALONE, ROW_HEIGHT, wallRow, type Hung } from './wallRow.ts';
import { listedOnBack } from '../../backend/wallPictures.ts';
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

/** Where the poster of the first show stands in the back wall's row, among the places the list states. */
const FIRST_SHOW_PLACE = 4;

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
  // With others beside it in the row, it and they are smaller.
  const inARow = listedOnBack();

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
      fades(picture.frame, { wall: spot.turn > 0 ? 'left' : spot.turn < 0 ? 'right' : 'back' });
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
    picture: Pick<Picture, 'name' | 'own' | 'seen' | 'wall' | 'group' | 'place' | 'ours'>,
  ) => {
    const frame = new THREE.Group();
    frame.add(framed(printPaper(map, true), size, finishes, true));
    baked(frame);
    litAtTheWalls(frame);
    hung[index] = { ...picture, frame, width: frameSize(size).width };
    (picture.own ? own : object).add(frame);
    place();
  };

  hang(0, assets.texture('poster', 'color', { width: 1 }), inARow ? ofHeight(ALONE, ROW_HEIGHT) : ALONE, {
    name: 'the poster of the first show',
    own: false,
    wall: 'back',
    place: FIRST_SHOW_PLACE,
    ours: true,
  });
  assets.wallPictures((map, pixels, picture, index, count) => {
    total = count + 1;
    hang(
      index + 1,
      map,
      picture.wall === 'back'
        ? ofHeight(pixels, ROW_HEIGHT)
        : printSize(pixels, picture.width),
      {
        name: picture.name,
        own: picture.own,
        seen: likeness(pixels),
        wall: picture.wall ?? 'right',
        group: picture.group,
        place: picture.place,
        ours: picture.ours,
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
