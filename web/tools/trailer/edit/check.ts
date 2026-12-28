// Looks at a finished film where sound and picture have to meet: how far from its frame each cue's sound lies in the
// encoded track, that each is heard and nothing else is, and how loud the film peaks.
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { FRAMES_PER_SECOND } from '../format.ts';
import { loudnessOf, monoSound } from '../mux/ffmpeg.ts';
import { LOUDNESS } from '../mux/master.ts';
import { astray } from '../sound/heroes.ts';
import { attackOf, lengthOf, SAMPLE_RATE, sampleOfFrame } from '../sound/signal.ts';
import type { Assembled } from './assemble.ts';

/** Kicks, drone and room lie below; what an effect is told by lies above. */
const FILTER = 'highpass=f=1500,highpass=f=1500';
/** The stretch of a cue's sound that is looked for, and how far from its frame. */
const HEAD = lengthOf(0.045),
  TAIL = lengthOf(0.06),
  REACH = lengthOf(0.045);
const WITHIN_MS = 8;

const milliseconds = (samples: number) => Math.round((samples * 100_000) / SAMPLE_RATE) / 100;

/** Where in `mix` the stretch of `stem` around `due` is found best: samples late, and how alike the two are, 0 to 1. */
function find(stem: Float32Array, mix: Float32Array, due: number) {
  const from = Math.max(0, due - HEAD),
    to = Math.min(stem.length, due + TAIL);
  let best = { late: 0, alike: -1 };
  for (let late = -REACH; late <= REACH; late += 1) {
    let both = 0,
      own = 0,
      other = 0;
    for (let index = from; index < to; index += 1) {
      const heard = mix[index + late] ?? 0;
      both += stem[index]! * heard;
      own += stem[index]! ** 2;
      other += heard ** 2;
    }
    const alike = both / Math.sqrt(own * other || 1);
    if (alike > best.alike) best = { late, alike };
  }
  return best;
}

const onsetOf = (sound: Float32Array, due: number) =>
  attackOf({ left: sound, right: sound }, Math.max(0, due - REACH), Math.min(sound.length, due + REACH)).onset;

/** Returns what is wrong with the film's sound, nothing if it is as it should be; writes what it measured into `out`. */
export async function check({ film, cues, effects }: Assembled, out: string) {
  const [stem, mix] = await Promise.all([effects, film].map(path => monoSound(path, SAMPLE_RATE, FILTER)));
  await mkdir(out, { recursive: true });

  const measured = cues.map(({ sound, frame }) => {
    const due = sampleOfFrame(frame, FRAMES_PER_SECOND),
      { late, alike } = find(stem!, mix!, due);
    return {
      sound,
      frame,
      /** Where the cue's own sound, taken from the effects track, lies in the film's. */
      matchMs: milliseconds(late),
      alike: Math.round(alike * 100) / 100,
      /** The loudest onset near the frame, whatever makes it, against the one of the effects alone. */
      onsetMs: milliseconds(onsetOf(mix!, due) - onsetOf(stem!, due)),
    };
  });
  const { lufs, truePeak } = await loudnessOf(film);
  const wrong = await astray(cues, effects, FRAMES_PER_SECOND);
  await writeFile(join(out, 'sync.json'), `${JSON.stringify({ lufs, truePeak, wrong, cues: measured }, null, 2)}\n`);
  const heard = measured.map(c => `${c.sound}@${c.frame} ${c.matchMs} ms (alike ${c.alike}, onset ${c.onsetMs})`);
  console.log(`${basename(film)}: ${lufs} LUFS, ${truePeak} dBTP; ${heard.join('; ')}`);
  return [
    ...wrong,
    ...measured
      .filter(cue => cue.sound === 'plug' && Math.abs(cue.matchMs) > WITHIN_MS)
      .map(cue => `the plug on frame ${cue.frame} is ${cue.matchMs} ms off`),
    ...(truePeak > LOUDNESS.truePeak ? [`its true peak is ${truePeak} dBTP, over ${LOUDNESS.truePeak}`] : []),
  ];
}
