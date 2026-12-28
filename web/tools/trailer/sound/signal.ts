export const SAMPLE_RATE = 48_000;

export type Stereo = { left: Float32Array; right: Float32Array };

/** A sound on its own, and the sample of it that is heard as the hit. */
export type Take = { sound: Stereo; hit: number };

export const silence = (samples: number): Stereo => ({
  left: new Float32Array(samples),
  right: new Float32Array(samples),
});
export const lengthOf = (seconds: number) => Math.round(seconds * SAMPLE_RATE);
export const sampleOfFrame = (frame: number, fps: number) => Math.round((frame * SAMPLE_RATE) / fps);
export const amplitudeOf = (decibels: number) => 10 ** (decibels / 20);

/** Adds `sound` from sample `at` on; what falls outside is left out. */
export function mixInto(into: Stereo, sound: Stereo, at: number, gain = 1) {
  const end = Math.min(sound.left.length, into.left.length - at);
  for (let index = Math.max(0, -at); index < end; index += 1) {
    into.left[at + index] += sound.left[index] * gain;
    into.right[at + index] += sound.right[index] * gain;
  }
}

export function peakOf({ left, right }: Stereo, from = 0, to = left.length) {
  let peak = 0;
  for (let index = from; index < to; index += 1) peak = Math.max(peak, Math.abs(left[index]), Math.abs(right[index]));
  return peak;
}

export function scaled(sound: Stereo, gain: number): Stereo {
  return { left: sound.left.map(value => value * gain), right: sound.right.map(value => value * gain) };
}

const QUIET = 0.2,
  LULL = lengthOf(0.004);

/**
 * Where the loudest hit between `from` and `to` is heard: its loudest sample, and its onset, the first sample of the
 * stretch up to there that is never quieter than a fifth of it for longer than 4 ms.
 */
export function attackOf({ left, right }: Stereo, from = 0, to = left.length) {
  const level = (index: number) => Math.max(Math.abs(left[index]), Math.abs(right[index]));
  let peak = from;
  for (let index = from + 1; index < to; index += 1) if (level(index) > level(peak)) peak = index;
  let onset = peak;
  for (let index = peak; index >= from && onset - index <= LULL; index -= 1)
    if (level(index) >= level(peak) * QUIET) onset = index;
  return { onset, peak };
}
