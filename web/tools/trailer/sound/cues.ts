import type { Sound as AppSound } from '../../../src/sound/sounds.ts';

export type { AppSound };

/** One sound of the film, heard on `frame`. `gain` is in dB on top of the film's mix. */
export type Cue = { frame: number; gain?: number; sound: Extract<AppSound, 'plug' | 'place'> | 'tick' };
