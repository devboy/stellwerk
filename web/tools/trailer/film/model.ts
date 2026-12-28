// A film as data: the shots in their order, what is made of each take, and how the whole is heard and handed out.
import { framesOf } from '../beats.ts';
import type { Excerpt } from '../edit/excerpt.ts';
import type { Keys } from '../edit/retime.ts';
import type { Lettering } from '../room/lettering.ts';
import type { Shot } from '../shot.ts';
import type { MusicChoice } from '../sound/music.ts';
import type { EndCard } from '../titles/sheet.ts';

export type FilmShot = {
  id: string;
  beats: number;
  /** What is filmed for it. Without, black under its card or its logo. */
  take?: Shot;
  /** Words painted into the room of its take. */
  words?: readonly Lettering[];
  /** The time of the take against that of the shot, where they differ. */
  retime?: Keys;
  /** Only this stretch of what that leaves, punched into as it says. */
  excerpt?: Excerpt;
  /** Whether the film's pointer is drawn. */
  pointer?: boolean;
  /** The one sound of this shot: the first of its kind. A `tick` is the click that is the event of the shot. */
  hero?: { sound: 'plug' | 'place' | 'tick'; gain?: number };
  card?: EndCard;
  /** The mark and name that open the film, all title layer. */
  logo?: true;
};

export type Film = {
  shots: readonly FilmShot[];
  music: MusicChoice;
  /** In the beats before this shot only what lies above `hz` is heard of the sound. */
  lowCut: { before: string; beats: number; hz: number };
  /** The size of the copy that is handed out, beside the one at the film's own size. */
  delivery: { width: number; height: number };
};

export type Placed = { shot: FilmShot; from: number; frames: number };

export function placed(shots: readonly FilmShot[]): Placed[] {
  let from = 0;
  return shots.map(shot => {
    const frames = framesOf(shot.beats),
      at = { shot, from, frames };
    from += frames;
    return at;
  });
}

export const lengthOf = (places: readonly Placed[]) => places.reduce((sum, { frames }) => sum + frames, 0);

/** Where a named shot begins, on the frames of the film. */
export function fromOf(places: readonly Placed[], id: string) {
  const found = places.find(({ shot }) => shot.id === id);
  if (!found) throw new Error(`the film has no shot '${id}'`);
  return found.from;
}
