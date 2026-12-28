// The music under the film: a track of a folder that lies outside the repository. TRAILER_MUSIC names the folder, which
// holds tracks.json and the tracks it lists.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { BEATS_PER_MINUTE, FRAMES_PER_BEAT, framesOf } from '../beats.ts';
import { fromOf, lengthOf, type Placed } from '../film/model.ts';
import { FRAMES_PER_SECOND } from '../format.ts';
import type { Music } from '../mux/soundtrack.ts';
import { REPOSITORY } from '../places.ts';

/** How loud the music is, in LUFS. */
const LEVEL = -18;

/** What tracks.json says of a track: its opening, in seconds into the file, and the speed that gives the film's beat. */
export type Track = { slug: string; file: string; bpm: number; start: number; ratio: number };

export type MusicChoice = {
  /** A track of tracks.json by its slug. */
  track: string;
  /**
   * The track's part that comes in `at` seconds after its opening lands on beat `beat` of the shot `on`. The track is
   * moved by whole beats.
   */
  lands: { at: number; on: string; beat: number };
  /** Over how many beats it dies away under the end card, silent on the film's last frame. */
  release: number;
};

/** The chosen track with the full path of its file; throws with what is missing. */
export async function trackFor({ track }: MusicChoice): Promise<Track> {
  const setting = process.env.TRAILER_MUSIC;
  if (!setting) throw new Error('TRAILER_MUSIC is not set: it names the folder with tracks.json and its tracks');
  const folder = resolve(REPOSITORY, setting),
    listed = await readFile(join(folder, 'tracks.json'), 'utf8').catch(() => {
      throw new Error(`TRAILER_MUSIC names ${folder}, which has no tracks.json`);
    }),
    found = (JSON.parse(listed) as Track[]).find(({ slug }) => slug === track);
  if (!found) throw new Error(`tracks.json has no track '${track}'`);
  if (Math.abs(found.bpm * found.ratio - BEATS_PER_MINUTE) > 0.1)
    throw new Error(`'${track}' at ${found.ratio} does not have the film's ${BEATS_PER_MINUTE.toFixed(2)} beats`);
  const file = join(folder, found.file);
  if (!existsSync(file)) throw new Error(`the track '${track}' is not there: ${file}`);
  return { ...found, file };
}

/**
 * Where in its file a track starts, so that what comes in `at` seconds after its opening is heard on the beat of frame
 * `on`: the track is moved by whole beats.
 */
export function startOf({ start, ratio }: Pick<Track, 'start' | 'ratio'>, at: number, on: number) {
  const beats = Math.round((at * FRAMES_PER_SECOND - on) / FRAMES_PER_BEAT);
  return start + ((beats * FRAMES_PER_BEAT) / FRAMES_PER_SECOND) * ratio;
}

export function musicOf({ lands, release }: MusicChoice, places: readonly Placed[], track: Track): Music {
  const on = fromOf(places, lands.on) + framesOf(lands.beat);
  return {
    file: track.file,
    start: startOf(track, lands.at, on),
    tempo: track.ratio,
    level: LEVEL,
    until: lengthOf(places) / FRAMES_PER_SECOND,
    release: framesOf(release) / FRAMES_PER_SECOND,
  };
}
