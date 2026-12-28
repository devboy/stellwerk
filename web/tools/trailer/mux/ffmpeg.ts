// Running ffmpeg and asking ffprobe what a picture is.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { FFMPEG, FFPROBE } from './binaries.ts';

const run = promisify(execFile);
const PATIENCE_MS = 15 * 60_000;

export const ffmpeg = async (args: readonly string[]) => {
  const { stderr } = await run(FFMPEG, ['-hide_banner', '-nostdin', '-y', '-v', 'error', ...args], {
    timeout: PATIENCE_MS,
  });
  return stderr;
};

export type Picture = {
  path: string;
  width: number;
  height: number;
  frames: number;
  pixelFormat: string;
  fps: number;
  /** Which matrix made its luma and chroma, and whether they use the whole range. */
  matrix?: string;
  fullRange: boolean;
};

async function ask(args: readonly string[]) {
  const { stdout } = await run(FFPROBE, ['-v', 'error', '-of', 'json', ...args], {
    timeout: PATIENCE_MS,
  });
  return JSON.parse(stdout);
}

const rateOf = (ratio: string) => {
  const [over, under] = ratio.split('/').map(Number);
  return over! / under!;
};

export async function probePicture(path: string): Promise<Picture> {
  const {
    streams: [stream],
  } = await ask([
    '-select_streams',
    'v:0',
    '-count_packets',
    '-show_entries',
    'stream=width,height,nb_read_packets,pix_fmt,r_frame_rate,color_space,color_range',
    '-i',
    path,
  ]);
  return {
    path,
    width: stream.width,
    height: stream.height,
    frames: Number(stream.nb_read_packets),
    pixelFormat: stream.pix_fmt,
    fps: rateOf(stream.r_frame_rate),
    matrix: stream.color_space,
    fullRange: stream.color_range === 'pc' || stream.pix_fmt.startsWith('yuvj'),
  };
}

export const secondsOfSound = async (path: string) =>
  Number((await ask(['-show_entries', 'format=duration', '-i', path])).format.duration);

/** How loud a stretch of a file is heard, in LUFS, and its true peak in dBTP. */
export async function loudnessOf(path: string, start = 0, seconds?: number) {
  const { stderr } = await run(
      FFMPEG,
      [
        ...['-hide_banner', '-nostdin', '-nostats', '-ss', String(start)],
        ...(seconds === undefined ? [] : ['-t', String(seconds)]),
        ...['-i', path, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'],
      ],
      { timeout: PATIENCE_MS },
    ),
    told = (what: RegExp) => {
      const value = what.exec(stderr)?.[1];
      if (value === undefined) throw new Error(`ffmpeg told no loudness for ${path}`);
      return Number(value);
    };
  return { lufs: told(/I:\s+(-?[\d.]+) LUFS/), truePeak: told(/Peak:\s+(-?[\d.]+) dBFS/) };
}

/** The sound of a file as one channel of samples, through `filters`. */
export async function monoSound(path: string, rate: number, filters: string) {
  const { stdout } = await run(
    FFMPEG,
    [
      '-hide_banner',
      '-nostdin',
      '-v',
      'error',
      '-i',
      path,
      '-vn',
      '-af',
      filters,
      '-ac',
      '1',
      '-ar',
      String(rate),
    ].concat(['-f', 'f32le', '-']),
    { timeout: PATIENCE_MS, encoding: 'buffer', maxBuffer: 1 << 29 },
  );
  return new Float32Array(stdout.buffer, stdout.byteOffset, stdout.byteLength / 4).slice();
}
