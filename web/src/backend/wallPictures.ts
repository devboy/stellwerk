/**
 * The pictures for the walls of the studio beyond the one that is part of it, from two places: the list a published build
 * carries, from the repository's `wall` branch, and the folder the user keeps beside their data, which only the server on
 * their own computer has.
 */
import { groupByName } from '../model/wallGroups.ts';
import { versioned } from './versioned.ts';

const WALLS = ['right', 'left', 'back'] as const;
type Wall = (typeof WALLS)[number];

/** `width` is that of the print in millimetres; without it, it is as large as a picture may be. */
/** `place` orders the back wall's row from left to right; `ours` marks the makers' own, which committed pictures show. */
export type ListedPicture = {
  file: string;
  width?: number;
  wall?: Wall;
  group?: string;
  place?: number;
  ours?: boolean;
};
export type WallPicture = Omit<ListedPicture, 'file'> & { name: string; url: string; own: boolean };

/** Set at build time from public/studio/wall/list.json, which a build without that branch does not have. */
declare const __WALL_PICTURES__: ListedPicture[];

async function ownFolder(): Promise<WallPicture[]> {
  if (import.meta.env.MODE === 'static') return [];
  const folder = `${import.meta.env.BASE_URL}posters/`;
  const response = await fetch(folder);
  if (!response.ok) throw new Error(`${folder}: ${response.status}`);
  const names = (await response.json()) as string[];
  return names.map(name => ({ name, url: folder + encodeURIComponent(name), group: groupByName(name), own: true }));
}

/** Whether the list hangs any picture on the back wall. */
export const listedOnBack = () => __WALL_PICTURES__.some(picture => picture.wall === 'back');

/** A list may name a wall this build has none of; the picture then hangs like one that names none. */
function known(file: string, wall: Wall | undefined): Wall | undefined {
  if (!wall || WALLS.includes(wall)) return wall;
  console.info(`No wall called ${wall} for ${file}.`);
  return undefined;
}

/** In the order they are hung: the listed ones, then the user's own. */
export async function wallPictures(): Promise<WallPicture[]> {
  const listed = __WALL_PICTURES__.map(({ file, wall, ...hung }) => ({
    ...hung,
    wall: known(file, wall),
    name: file,
    url: versioned(`${import.meta.env.BASE_URL}studio/wall/${file}`),
    own: false,
  }));
  return [...listed, ...(await ownFolder())];
}
