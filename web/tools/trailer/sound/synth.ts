// The film's own sound, the pointer's tick, computed sample by sample from noise and a sine. Its loudness is set by the
// mix.
import { seeded } from '../chance.ts';
import { lengthOf, SAMPLE_RATE, silence, type Take } from './signal.ts';

/** A state-variable filter (topology-preserving), whose cutoff may move from sample to sample. */
export function createFilter(pass: 'low' | 'band' | 'high') {
  let first = 0,
    second = 0;
  return (input: number, cutoff: number, sharpness = Math.SQRT1_2) => {
    const g = Math.tan((Math.PI * cutoff) / SAMPLE_RATE),
      k = 1 / sharpness,
      a = 1 / (1 + g * (g + k)),
      high = input - second,
      band = a * first + g * a * high,
      low = second + g * band;
    first = 2 * band - first;
    second = 2 * low - second;
    return pass === 'low' ? low : pass === 'band' ? band : input - k * band - low;
  };
}

const noise = (chance: () => number) => () => chance() * 2 - 1;

/** A tone that glides from one pitch to another over its length, one value per call. */
function createTone(from: number, to: number, seconds: number) {
  let phase = 0;
  return (time: number) => {
    phase += (2 * Math.PI * from * (to / from) ** Math.min(1, time / seconds)) / SAMPLE_RATE;
    return Math.sin(phase);
  };
}

const TICK_SECONDS = 0.04;
/** An A, two octaves above the one that instruments tune to. */
const TICK_PITCH = 1760;

/** The pointer: a dull click a few milliseconds long over a faint note. */
export function tick(seed: string): Take {
  const white = noise(seeded(seed)),
    band = createFilter('band'),
    soften = createFilter('low'),
    tone = createTone(TICK_PITCH, TICK_PITCH, TICK_SECONDS);
  const sound = silence(lengthOf(TICK_SECONDS));
  for (let index = 0; index < sound.left.length; index += 1) {
    const time = index / SAMPLE_RATE,
      click = soften(band(white(), 2200, 1), 4500) * Math.exp(-time / 0.0018),
      note = tone(time) * Math.exp(-time / 0.007);
    sound.left[index] = sound.right[index] = Math.min(1, time / 0.0006) * (click + 0.45 * note);
  }
  return { sound, hit: 0 };
}
