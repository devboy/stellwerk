// The app's sounds, against a recording of them. After a change that is meant to be heard, `RECORD_SOUNDS=1` records anew.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import type { Sound } from '../src/sound/sounds.ts';
import { ROOT } from './scenario.ts';
import { renderSounds, type Take } from './soundRender.ts';

const EVERY = Object.keys({ take: 0, plug: 0, unplug: 0, lift: 0, place: 0 } satisfies Record<Sound, 0>) as Sound[];
// All of them in one player as well, which shows what one sound leaves behind for the next.
const TAKES: Take[] = [1, 2].flatMap(seed => [...EVERY.map(sound => [sound]), EVERY].map(plays => ({ plays, seed })));
const FORMAT = { sampleRate: 22_050, seconds: 0.15, channels: 1 };
const LENGTH = Math.ceil(FORMAT.sampleRate * FORMAT.seconds);
/** Far above what computers and versions of Chrome differ by, and far below what can be heard. */
const ALLOWED = 1e-4;
/** The takes one after another, 16 bits a sample. */
const RECORDING = join(import.meta.dirname, 'sounds.pcm'),
  FULL = 32_767;

test('the sounds are as they were recorded', { timeout: 60_000 }, async () => {
  const rendered = await renderSounds(join(ROOT, 'web/src/sound/sounds.ts'), FORMAT, TAKES);
  if (process.env.RECORD_SOUNDS) {
    const samples = rendered.flatMap(([mono]) => Array.from(mono!, sample => Math.round(sample * FULL)));
    await writeFile(RECORDING, new Int16Array(samples));
    return;
  }
  const file = await readFile(RECORDING);
  assert.equal(file.byteLength, TAKES.length * LENGTH * 2, 'the recording is not of these takes');
  const recorded = new Int16Array(file.buffer, file.byteOffset, file.byteLength / 2);
  const drifted = TAKES.flatMap(({ plays, seed }, take) => {
    const difference = rendered[take]![0]!.reduce(
      (most, sample, index) => Math.max(most, Math.abs(sample - recorded[take * LENGTH + index]! / FULL)),
      0,
    );
    return difference > ALLOWED ? [`${plays.join(' + ')}, seed ${seed}: off by ${difference.toExponential(1)}`] : [];
  });
  assert.deepEqual(drifted, [], 'the sounds have changed');
});
