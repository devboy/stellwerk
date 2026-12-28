// node --experimental-strip-types tools/trailer/make.ts [--shoot]
// Makes the trailer from the takes that are there: `trailer.mp4` and, at the film's full size, `trailer-full.mp4` in
// TRAILER_OUT (build/trailer). --shoot films every shot anew first, from the build in TRAILER_SITE (build/trailer-site,
// made by `make site VITE_TEST_HOOKS=1`). TRAILER_MUSIC names the folder of the music. It fails where a take is
// missing or stale, or the finished film's sound is not as it should be.
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { checkTakes, filmTakes } from './capture/takes.ts';
import { assemble } from './edit/assemble.ts';
import { check } from './edit/check.ts';
import { fromOf, placed } from './film/model.ts';
import { TRAILER } from './film/trailer.ts';
import { framesOf, FRAMES_PER_BEAT } from './beats.ts';
import { FRAMES_PER_SECOND, WIDE } from './format.ts';
import { made } from './made.ts';
import { master, type Master } from './mux/master.ts';
import { OUT, WORK } from './places.ts';
import { trackFor } from './sound/music.ts';

/** The stretch without its low end, in seconds into the film. */
function lowCut() {
  const { before, beats, hz } = TRAILER.lowCut,
    beat = fromOf(placed(TRAILER.shots), before) / FRAMES_PER_BEAT,
    seconds = (of: number) => of * (framesOf(1) / FRAMES_PER_SECOND);
  return { from: seconds(beat - beats), until: seconds(beat), hz };
}

/** The two copies that are handed out: at the size they are delivered and at the film's own. */
async function handOut(film: string) {
  const marks = join(WORK, 'marks'),
    lowCuts = [lowCut()],
    copies: [string, Master][] = [
      ['trailer.mp4', { ...TRAILER.delivery, lowCuts }],
      ['trailer-full.mp4', { width: WIDE.width, height: WIDE.height, lowCuts }],
    ];
  for (const [name, as] of copies) {
    const out = join(OUT, name);
    await made(marks, out, as, [film, join(import.meta.dirname, 'mux/master.ts')], () => master(film, out, as));
    console.log(out);
  }
}

const { values } = parseArgs({ options: { shoot: { type: 'boolean' } } });

try {
  // First of all, so that nothing is filmed for a film that cannot be cut.
  const track = await trackFor(TRAILER.music),
    shots = TRAILER.shots.flatMap(({ take }) => (take ? [take] : []));
  await (values.shoot ? filmTakes(shots) : checkTakes(shots));
  const assembled = await assemble(TRAILER, track);
  await handOut(assembled.film);
  for (const fault of await check(assembled, join(OUT, 'sync'))) {
    console.error(`${assembled.film}: ${fault}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
