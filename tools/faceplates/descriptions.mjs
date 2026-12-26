import { readFile, readdir } from 'node:fs/promises';

/** Our descriptions of modules, or of gear, by the definition ids their variants cover. */
export async function descriptions(kind = 'modules') {
  const found = new Map(),
    folder = new URL(`${kind}/`, import.meta.url);
  for (const file of (await readdir(folder)).filter(name => name.endsWith('.json'))) {
    const description = JSON.parse(await readFile(new URL(file, folder), 'utf8'));
    for (const id of Object.keys(description.variants)) found.set(id, description);
  }
  return found;
}
