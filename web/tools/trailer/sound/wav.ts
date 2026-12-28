// Stereo 24-bit PCM at the film's sample rate, the one kind of sound file the film's parts hand each other.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { SAMPLE_RATE, type Stereo } from './signal.ts';

const HEADER = 44,
  CHANNELS = 2,
  BYTES = 3,
  FRAME = CHANNELS * BYTES,
  FULL = 0x7fffff;

export async function writeWav(file: string, { left, right }: Stereo) {
  const data = left.length * FRAME,
    bytes = Buffer.alloc(HEADER + data);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(HEADER - 8 + data, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(CHANNELS, 22);
  bytes.writeUInt32LE(SAMPLE_RATE, 24);
  bytes.writeUInt32LE(SAMPLE_RATE * FRAME, 28);
  bytes.writeUInt16LE(FRAME, 32);
  bytes.writeUInt16LE(BYTES * 8, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(data, 40);
  const whole = (value: number) => Math.round(Math.max(-1, Math.min(1, value)) * FULL);
  for (let index = 0; index < left.length; index += 1) {
    bytes.writeIntLE(whole(left[index]), HEADER + index * FRAME, BYTES);
    bytes.writeIntLE(whole(right[index]), HEADER + index * FRAME + BYTES, BYTES);
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes);
}
