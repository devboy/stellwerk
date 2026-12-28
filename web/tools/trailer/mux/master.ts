// How loud the film is heard, and the copy of the finished film that is handed out: at its size, with the stretches in
// which the low end of the sound is taken away.
import { ffmpeg, loudnessOf } from './ffmpeg.ts';
import { SOUND_CODEC } from './codec.ts';
import { amplitudeOf, SAMPLE_RATE } from '../sound/signal.ts';

/** How loud the film is heard. */
export const LOUDNESS = { lufs: -16, truePeak: -1.5 };

export type Master = {
  width: number;
  height: number;
  /** Stretches in seconds in which only what lies above `hz` is heard; each ends dry, on its last moment. */
  lowCuts?: readonly { from: number; until: number; hz: number }[];
};

/** How long the low end takes to go, and to come back. */
const LEAVES = 0.12,
  RETURNS = 0.004;
/** Where the limiter holds, under the most true peak a film may have, as the encoder goes over it. */
const CEILING_DB = LOUDNESS.truePeak - 0.6;
/** How near the loudness has to be, in LUFS, before it is left as it is. */
const NEAR = 0.2;

/** The limiter works on four times the samples, so that it holds the peaks between them too. */
const levelled = (gain: number) =>
  [
    `volume=${gain.toFixed(2)}dB`,
    `aresample=${4 * SAMPLE_RATE}`,
    `alimiter=limit=${amplitudeOf(CEILING_DB)}:level=false:latency=true`,
    `aresample=${SAMPLE_RATE}`,
  ].join(',');

/**
 * Writes `out` with `write`, given the filters that bring the sound of `film` to the film's loudness; once more where the
 * limiter has taken too much of it.
 */
async function atLoudness(film: string, out: string, write: (filters: string) => Promise<unknown>) {
  let gain = LOUDNESS.lufs - (await loudnessOf(film)).lufs;
  await write(levelled(gain));
  const short = LOUDNESS.lufs - (await loudnessOf(out)).lufs;
  if (Math.abs(short) <= NEAR) return;
  gain += short;
  await write(levelled(gain));
}

/** `film` with its sound at the film's loudness and its picture taken over as it is. */
export const level = (film: string, out: string) =>
  atLoudness(film, out, filters =>
    ffmpeg([
      ...['-i', film, '-map', '0:v', '-map', '0:a', '-c:v', 'copy', '-af', filters],
      ...SOUND_CODEC,
      ...['-movflags', '+faststart', out],
    ]),
  );

/** How much of the filtered sound is heard at a moment, from 0 to 1. */
const filtered = ({ from, until }: { from: number; until: number }) =>
  `clip((t-${from})/${LEAVES},0,1)*clip((${until}-t)/${RETURNS},0,1)`;

function lowCut(cut: NonNullable<Master['lowCuts']>[number], index: number) {
  const part = filtered(cut),
    [dry, low, held, passed] = ['dry', 'low', 'held', 'passed'].map(name => `${name}${index}`);
  return [
    `asplit[${dry}][${low}]`,
    `[${low}]highpass=f=${cut.hz},highpass=f=${cut.hz},asetnsamples=n=64,volume=eval=frame:volume='${part}'[${passed}]`,
    `[${dry}]asetnsamples=n=64,volume=eval=frame:volume='1-${part}'[${held}]`,
    `[${held}][${passed}]amix=inputs=2:normalize=0`,
  ].join(';');
}

export async function master(film: string, out: string, { width, height, lowCuts = [] }: Master) {
  await atLoudness(film, out, filters => {
    const sound = [...lowCuts.map(lowCut), filters].join(',');
    return ffmpeg([
      ...['-i', film, '-filter_complex', `[0:v]scale=${width}:${height}:flags=lanczos[picture];[0:a]${sound}[sound]`],
      ...['-map', '[picture]', '-map', '[sound]'],
      ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-profile:v', 'high', '-pix_fmt', 'yuv420p'],
      ...['-x264-params', 'aq-mode=3:deblock=-1,-1'],
      ...['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'],
      ...SOUND_CODEC,
      ...['-movflags', '+faststart', out],
    ]);
  });
}
