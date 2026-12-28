import { rm, writeFile } from 'node:fs/promises';
import { ffmpeg, probePicture } from './ffmpeg.ts';
import { level } from './master.ts';
import { soundtrack, type Music } from './soundtrack.ts';

export type Join = {
  /** The encoded shots in their order, and where the list of them is written for ffmpeg. */
  shots: readonly { path: string; frames: number }[];
  list: string;
  fps: number;
  effects: string;
  music: Music;
  out: string;
};

/** The shots one after the other, taken over as they are, with the film's sound at the film's loudness. */
export async function join({ shots, list, fps, effects, music, out }: Join) {
  const frames = shots.reduce((sum, shot) => sum + shot.frames, 0),
    sound = await soundtrack(effects, music, frames / fps, 1),
    /** The mix as it is, unclipped, until its level is set. */
    mix = `${out}.mix.mov`;
  await writeFile(list, shots.map(({ path }) => `file '${path}'\n`).join(''));
  await ffmpeg([
    ...['-f', 'concat', '-safe', '0', '-i', list],
    ...sound.inputs,
    ...['-filter_complex', sound.filters],
    ...['-map', '0:v', '-map', '[sound]', '-c:v', 'copy'],
    ...['-c:a', 'pcm_f32le', mix],
  ]);
  await level(mix, out);
  await rm(mix);
  const made = await probePicture(out);
  if (made.frames !== frames) throw new Error(`${out} has ${made.frames} frames, the film has ${frames}`);
}
