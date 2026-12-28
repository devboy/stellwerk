import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { FRAMES_PER_SECOND } from '../format.ts';
import { FFMPEG } from '../mux/binaries.ts';

export type Pictures = {
  write(png: Buffer): Promise<void>;
  /** Waits until the file is written. */
  close(): Promise<void>;
  /** Gives the file up. */
  abort(): void;
};

function ffmpeg(rate: number, out: readonly string[]): Pictures {
  const run = spawn(
      FFMPEG,
      ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(rate), '-c:v', 'png', '-i', '-', ...out],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    ),
    ended = once(run, 'close');
  return {
    async write(png) {
      if (!run.stdin.write(png)) await once(run.stdin, 'drain');
    },
    async close() {
      run.stdin.end();
      const [code] = await ended;
      if (code !== 0) throw new Error(`ffmpeg ended with ${code}`);
    },
    abort() {
      run.stdin.destroy();
      run.kill();
    },
  };
}

/** Colours go into the film the way players take them out again: BT.709, studio range. */
const FILM =
  'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,' +
  // Said on the frames themselves, or what the pictures came with wins over what the encoder is told.
  'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709';
const X264 = [
  ...['-c:v', 'libx264', '-preset', 'medium', '-crf', '10'],
  ...['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'],
  ...['-movflags', '+faststart'],
];

/** A film at `rate` frames a second from `samples` pictures a frame, each frame the mean of its samples: motion blur. */
export function filmFile(file: string, samples = 1, rate = FRAMES_PER_SECOND): Pictures {
  const mean =
    samples > 1
      ? `tmix=frames=${samples},select='eq(mod(n\\,${samples})\\,${samples - 1})',setpts=N/(${rate}*TB),`
      : '';
  return ffmpeg(rate * samples, ['-vf', mean + FILM, ...X264, '-r', String(rate), file]);
}
