/**
 * Says where the pictures of two builds differ, and keeps before, after and what differs side by side:
 *
 *   node --experimental-strip-types web/tools/pictures/report.ts <before> <after> <out>
 *
 * The folders are what `take.ts` leaves. It exits with 1 when a picture differs or has no counterpart.
 */
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join, parse } from 'node:path';
import sharp from 'sharp';
import { differing, type Pixels } from './compare.ts';

/** This share of a picture may differ: none does between two runs of the same build. */
const LIMIT = 0.0002;

const [before, after, out] = process.argv.slice(2);
if (!before || !after || !out) throw new Error('usage: report.ts <before> <after> <out>');

const pixels = async (picture: Buffer): Promise<Pixels> => {
  const { data, info } = await sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

/** Before, after, and after with what differs in red. */
async function sideBySide(file: string, one: Buffer, two: Buffer, marked: Uint8Array) {
  const { data, width, height } = await pixels(two);
  const shown = Buffer.from(data);
  marked.forEach((mark, at) => mark && shown.set([255, 0, 60], at * 3));
  const marks = await sharp(shown, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
  await sharp({ create: { width: width * 3, height, channels: 3, background: '#000' } })
    .composite([one, two, marks].map((input, at) => ({ input, left: at * width, top: 0 })))
    .png()
    .toFile(file);
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
/** Beside a still lies a note of what it shows. */
const picturesIn = async (folder: string) => (await readdir(folder)).filter(file => /\.(png|webp|jpg)$/.test(file));
const earlier = await picturesIn(before),
  later = await picturesIn(after);
const files = [...new Set([...earlier, ...later])].sort();
let other = 0;
for (const file of files) {
  const { name } = parse(file);
  if (!earlier.includes(file) || !later.includes(file)) {
    other++;
    console.log(`${earlier.includes(file) ? 'GONE   ' : 'NEW    '} ${name}`);
    continue;
  }
  const [one, two] = await Promise.all([before, after].map(folder => readFile(join(folder, file))));
  const { share, marked } = differing(await pixels(one!), await pixels(two!));
  const over = share > LIMIT;
  if (over) {
    other++;
    await sideBySide(join(out, `${name}.diff.png`), one!, two!, marked);
  }
  console.log(`${over ? 'DIFFERS' : 'same   '} ${name.padEnd(14)} ${(share * 100).toFixed(4)} %`);
}
console.log(`${files.length - other} of ${files.length} the same; ${out}`);
process.exit(other || !files.length ? 1 : 0);
