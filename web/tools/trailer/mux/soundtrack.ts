// The film's sound: the effects as they are, and under them the music.
import { amplitudeOf, SAMPLE_RATE } from '../sound/signal.ts';
import { loudnessOf, secondsOfSound } from './ffmpeg.ts';

/**
 * A track under the film. It is played from `start` seconds into the file at `tempo` times its speed, the pitch going
 * with the speed as on a turntable, at `level` LUFS. It comes in without a swell and ends `until` seconds into the
 * film, dying away over the last `release` seconds of that.
 */
export type Music = { file: string; start: number; tempo: number; level: number; until: number; release: number };

/** How far a track may be sped up or slowed to fit the film's beat. */
const MOST_TEMPO = 0.03;
/** As short as a cut can be without a click. */
const DECLICK_SECONDS = 0.005;
/** How far down a release goes, evenly in dB, before the last of it is nothing. */
const RELEASE_DB = 40;

/**
 * A fade to silence over `seconds` from `from` whose level falls by the same in dB every moment, so that it is heard to
 * fade from its start on: an equal-power curve stays loud until near its end.
 */
function releaseFilters(from: number, seconds: number) {
  const floor = amplitudeOf(-RELEASE_DB),
    gone = `clip((t-${from})/${seconds},0,1)`;
  return [
    // In pieces short enough that the steps of the level are not heard.
    'asetnsamples=n=128',
    `volume=eval=frame:volume='(exp(${Math.log(floor)}*${gone})-${floor})/${1 - floor}'`,
  ];
}

/** The inputs from number `first` on, and the filters from them to `[sound]`, `seconds` long. */
export async function soundtrack(effects: string, music: Music, seconds: number, first: number) {
  const whole = `apad=whole_dur=${seconds},atrim=end=${seconds}[sound]`,
    { file, start, tempo, level, until, release } = music;
  if (Math.abs(tempo - 1) > MOST_TEMPO + 1e-9)
    throw new Error(`a tempo of ${tempo} is more than ${MOST_TEMPO * 100} % from the track's own`);
  const needed = start + until * tempo,
    there = await secondsOfSound(file);
  if (start < 0 || there < needed - 1 / SAMPLE_RATE)
    throw new Error(`the film needs ${file} from ${start.toFixed(2)} to ${needed.toFixed(2)} s of ${there.toFixed(2)}`);
  const gain = level - (await loudnessOf(file, start, until * tempo)).lufs;

  return {
    inputs: ['-i', effects, '-ss', String(start), '-i', file],
    filters: [
      `[${first + 1}:a]${[
        // First of all, so that a track that is over full scale in places is under it before anything works on it.
        'aformat=sample_fmts=fltp',
        `volume=${gain.toFixed(2)}dB`,
        `aresample=${SAMPLE_RATE}`,
        `asetrate=${Math.round(SAMPLE_RATE * tempo)}`,
        `aresample=${SAMPLE_RATE}`,
        'aformat=channel_layouts=stereo',
        `atrim=end=${until}`,
        `afade=t=in:d=${DECLICK_SECONDS}`,
        ...releaseFilters(until - release, release),
      ].join(',')}[music]`,
      `[${first}:a][music]amix=inputs=2:normalize=0:duration=longest,${whole}`,
    ].join(';'),
  };
}
