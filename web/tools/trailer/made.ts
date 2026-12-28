// Remembers what each file was made from, so that a second run remakes only what depends on what has changed.
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';

/** The source files of a part, so that what it made is made anew when it has changed. */
export const sourcesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter(name => /\.(tsx?|css)$/.test(name) && !name.endsWith('.test.ts'))
    .sort()
    .map(name => join(folder, name));

/** A short name for a value: the same for the same one. */
export const printOf = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** The same for the same files under `root`, wherever `root` lies. */
export async function contentOf(root: string, files: readonly string[]) {
  const hash = createHash('sha256');
  for (const file of files) hash.update(`${relative(root, file)}\0`).update(await readFile(file));
  return hash.digest('hex').slice(0, 16);
}

const stampOf = async (path: string) => {
  const { size, mtimeMs } = await stat(path);
  return [path, size, mtimeMs];
};

/** `make` writes `out` unless it is already there, made of the same `inputs` by the same `recipe`. */
export async function made(
  marks: string,
  out: string,
  recipe: unknown,
  inputs: readonly string[],
  make: () => Promise<unknown>,
) {
  const print = printOf([out, recipe, await Promise.all(inputs.map(stampOf))]),
    mark = join(marks, `${basename(out)}.of`);
  const [had, there] = await Promise.all([
    readFile(mark, 'utf8').catch(() => null),
    stat(out).then(
      () => true,
      () => false,
    ),
  ]);
  if (had === print && there) return;
  await rm(mark, { force: true });
  await Promise.all([mkdir(marks, { recursive: true }), mkdir(dirname(out), { recursive: true })]);
  await make();
  await writeFile(mark, print);
  console.log('made', out);
}
