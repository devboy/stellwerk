// Which wall pictures a published page may carry: those the wall's list marks `ours`, our own or cleared for us.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LIST = 'list.json',
  CREDITS = 'CREDITS.md';

function read(folder) {
  const list = join(folder, LIST);
  const listed = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : [];
  const open = listed.filter(({ ours }) => ours === true);
  return { listed, open, files: new Set([LIST, CREDITS, ...open.map(({ file }) => file)]) };
}

/** Takes out of a fetched folder all that may not be published: the pictures, their places in the list, their credits. */
export function keepPublic(folder) {
  if (!existsSync(folder)) return;
  const { open, files } = read(folder);
  for (const name of readdirSync(folder)) if (!files.has(name)) rmSync(join(folder, name), { recursive: true });
  writeFileSync(join(folder, LIST), `${JSON.stringify(open, null, 2)}\n`);
  const credits = join(folder, CREDITS);
  if (!existsSync(credits)) return;
  // A section's heading names its pictures; the text before the first section stays.
  const sections = readFileSync(credits, 'utf8').split(/^(?=## )/m);
  const kept = sections.filter(
    section => !section.startsWith('## ') || open.some(({ file }) => section.split('\n', 1)[0].includes(file)),
  );
  writeFileSync(credits, kept.join(''));
}

/** What a folder holds or lists that may not be published. */
export function notPublic(folder) {
  if (!existsSync(folder)) return [];
  const { listed, open, files } = read(folder);
  const closed = listed.filter(picture => !open.includes(picture)).map(({ file }) => file);
  return [...new Set([...closed, ...readdirSync(folder).filter(name => !files.has(name))])].sort();
}
