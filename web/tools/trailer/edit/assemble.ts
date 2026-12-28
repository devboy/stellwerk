// From takes to the finished film at its own size: scenes, title layers, shot pictures, effects and music, each kept in
// the work folder, so that a second run does only what a change calls for.
import { join as path } from 'node:path';
import { FRAMES_PER_SECOND, WIDE } from '../format.ts';
import { lengthOf, placed, type Film } from '../film/model.ts';
import { made, printOf, sourcesIn } from '../made.ts';
import { join } from '../mux/join.ts';
import { encodeShot } from '../mux/shot.ts';
import { WORK } from '../places.ts';
import type { Cue } from '../sound/cues.ts';
import { renderEffects } from '../sound/effects.ts';
import { heroesOf } from '../sound/heroes.ts';
import { musicOf, type Track } from '../sound/music.ts';
import { writeWav } from '../sound/wav.ts';
import { titlePainter } from '../titles/layers.ts';
import { sceneMaker, type Filmed } from './scenes.ts';
import { eventsOf, sheetsOf } from './timeline.ts';
import { inTurns } from './turns.ts';

/** How many shots are worked on at once. */
const AT_ONCE = 3;
const SOUND_SOURCES = [
  ...sourcesIn(path(import.meta.dirname, '../sound')),
  path(import.meta.dirname, '../chance.ts'),
  path(import.meta.dirname, '../../../src/sound/sounds.ts'),
];
const MUX_SOURCES = sourcesIn(path(import.meta.dirname, '../mux'));

/** A finished film, with what the check needs to know of it. */
export type Assembled = { film: string; cues: readonly Cue[]; effects: string };

export async function assemble({ shots, music }: Film, track: Track): Promise<Assembled> {
  const marks = path(WORK, 'marks'),
    painter = titlePainter(marks),
    maker = sceneMaker(marks),
    places = placed(shots),
    frames = lengthOf(places),
    filmed = new Map<string, Filmed>(),
    sceneOf = (id: string) => filmed.get(id)?.scene;
  try {
    for (const { shot } of places) {
      const scene = await maker.of(shot);
      if (scene) filmed.set(shot.id, scene);
    }
    const sheets = sheetsOf(places, sceneOf, WIDE);
    const pictures = await inTurns(AT_ONCE, places, async ({ shot, frames }, index) => {
      const scene = filmed.get(shot.id)?.video,
        sheet = sheets[index],
        layer = sheet ? path(WORK, 'titles', `${shot.id}-${printOf(sheet)}.mov`) : undefined;
      if (sheet) await painter.paint(sheet, layer!);
      const inputs = [scene, layer].filter(input => input !== undefined),
        picture = path(WORK, 'shots', `${shot.id}-${printOf([inputs, frames])}.mp4`);
      await made(marks, picture, frames, [...inputs, ...MUX_SOURCES], () =>
        encodeShot({ ...WIDE, fps: FRAMES_PER_SECOND, frames, scene, layer, out: picture }),
      );
      return { path: picture, frames };
    });

    const cues = heroesOf(eventsOf(places, sceneOf), shots),
      effects = path(WORK, `effects-${printOf(cues)}.wav`);
    await made(marks, effects, [frames, cues], SOUND_SOURCES, async () =>
      writeWav(effects, await renderEffects(cues, frames, FRAMES_PER_SECOND)),
    );

    const under = musicOf(music, places, track),
      film = path(WORK, 'film.mp4'),
      inputs = [...pictures.map(picture => picture.path), effects, under.file];
    await made(marks, film, { pictures, under }, [...inputs, ...MUX_SOURCES], () =>
      join({
        shots: pictures,
        list: path(marks, 'film.shots'),
        fps: FRAMES_PER_SECOND,
        effects,
        music: under,
        out: film,
      }),
    );
    return { film, cues, effects };
  } finally {
    await painter.close();
    await maker.close();
  }
}
