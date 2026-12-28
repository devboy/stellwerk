import { openAppVoice, type AppVoice } from './appVoice.ts';
import type { AppSound, Cue } from './cues.ts';
import { amplitudeOf, mixInto, peakOf, sampleOfFrame, scaled, silence, type Stereo, type Take } from './signal.ts';
import { createFilter, tick } from './synth.ts';

/**
 * How loud everything is in the film, as peaks in dBFS. The app's sounds are all turned up by what brings the plug's
 * peak to `plug`.
 */
const LEVELS = { plug: -6, tick: -17 };
/** Where the app's proportions do not serve a film: a landing would drown the plug. */
const TRIM_DB: Partial<Record<AppSound, number>> = { place: -3 };
/** The effects stand under the music: turned by this gain in dB, and kept to this band in Hz, clear of kick and hats. */
const UNDER = { gain: 5, highpass: 180, lowpass: 5000 };

const atPeak = (take: Take, level: number): Take => ({
  sound: scaled(take.sound, amplitudeOf(level) / peakOf(take.sound)),
  hit: take.hit,
});

async function takeOf(cue: Cue, app: AppVoice, appGain: number): Promise<Take> {
  // Named by what and when, so that a cue added or removed changes no other one.
  const seed = `${cue.sound}@${cue.frame}`;
  if (cue.sound === 'tick') return atPeak(tick(seed), LEVELS.tick);
  const { sound, hit } = await app.take(cue.sound, seed);
  return { sound: scaled(sound, appGain * amplitudeOf(TRIM_DB[cue.sound] ?? 0)), hit };
}

/** 12 dB an octave on either side of the band. */
function putUnder({ left, right }: Stereo) {
  const { gain, highpass, lowpass } = UNDER;
  for (const side of [left, right]) {
    const high = createFilter('high'),
      low = createFilter('low'),
      level = amplitudeOf(gain);
    for (let index = 0; index < side.length; index += 1)
      side[index] = low(high(side[index]!, highpass), lowpass) * level;
  }
}

/** The effects of the film, exactly as long as its frames; every cue's hit is on the first sample of its frame. */
export async function renderEffects(cues: readonly Cue[], frames: number, fps: number): Promise<Stereo> {
  const mix = silence(sampleOfFrame(frames, fps)),
    app = await openAppVoice();
  try {
    const appGain = amplitudeOf(LEVELS.plug) / peakOf((await app.take('plug', 'loudness')).sound);
    for (const cue of cues) {
      const { sound, hit } = await takeOf(cue, app, appGain);
      mixInto(mix, sound, sampleOfFrame(cue.frame, fps) - hit, amplitudeOf(cue.gain ?? 0));
    }
  } finally {
    await app.close();
  }
  putUnder(mix);
  return mix;
}
