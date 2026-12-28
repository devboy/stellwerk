// A film made of chosen pictures of another: on each frame the one that is asked for, never an earlier one than on the
// frame before. Everything stays in the BT.709 planes of the source.
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { FFMPEG } from './binaries.ts';

type Composition = { width: number; height: number; frames: number; fps: number; out: string };

/** The pictures of a video, one after the other. */
function reader(video: string, { width, height }: Composition) {
  const bytes = (width * height * 3) / 2,
    run = spawn(
      FFMPEG,
      [
        ...['-v', 'error', '-nostdin', '-i', video, '-fps_mode', 'passthrough'],
        ...['-vf', `scale=${width}:${height}:flags=lanczos,format=yuv420p`],
        ...['-f', 'rawvideo', '-'],
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    ),
    chunks = run.stdout[Symbol.asyncIterator](),
    picture = Buffer.alloc(bytes);
  let rest: Buffer = Buffer.alloc(0),
    at = -1;
  const read = async () => {
    let filled = 0;
    while (filled < bytes) {
      if (!rest.length) {
        const { value, done } = await chunks.next();
        if (done) return false;
        rest = value as Buffer;
      }
      const taken = rest.copy(picture, filled, 0, bytes - filled);
      filled += taken;
      rest = rest.subarray(taken);
    }
    return true;
  };
  return {
    async picture(index: number) {
      if (index < at) throw new Error(`${video}: asked for picture ${index} after ${at}`);
      while (at < index) {
        if (!(await read())) throw new Error(`${video} has no picture ${index}`);
        at += 1;
      }
      return picture;
    },
    // Blocked on a pipe nothing reads any more, ffmpeg does not end on a polite signal.
    close: () => void run.kill('SIGKILL'),
  };
}

/** How the pictures are written: nearly without loss, and tagged as their source is. */
const WRITTEN = [
  ...['-vf', 'setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709'],
  ...['-c:v', 'libx264', '-preset', 'medium', '-crf', '10'],
  ...['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart'],
];

export async function pickPictures(video: string, pick: (frame: number) => number, composition: Composition) {
  const { width, height, frames, fps, out } = composition,
    source = reader(video, composition),
    writer: ChildProcess = spawn(
      FFMPEG,
      [
        ...['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${width}x${height}`],
        ...['-r', String(fps), '-i', '-', ...WRITTEN, out],
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    ),
    ended = once(writer, 'close');
  try {
    for (let index = 0; index < frames; index += 1) {
      // A copy: the reader's buffer is filled anew while the writer may still hold it.
      const frame = Buffer.from(await source.picture(pick(index)));
      if (!writer.stdin!.write(frame)) await once(writer.stdin!, 'drain');
    }
    writer.stdin!.end();
    const [code] = await ended;
    if (code !== 0) throw new Error(`ffmpeg ended with ${code} writing ${out}`);
  } finally {
    source.close();
  }
}
