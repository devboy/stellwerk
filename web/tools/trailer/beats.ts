import { FRAMES_PER_SECOND } from './format.ts';

/** Everything in the film is timed in beats, 28 frames each: 128.57 a minute, where every beat begins with a frame. */
export const FRAMES_PER_BEAT = 28;
export const BEATS_PER_MINUTE = (60 * FRAMES_PER_SECOND) / FRAMES_PER_BEAT;

export const framesOf = (beats: number) => Math.round(beats * FRAMES_PER_BEAT);
export const beatAt = (frame: number) => frame / FRAMES_PER_BEAT;
