import { readFile, readdir } from 'node:fs/promises';

const modules = new URL('modules/', import.meta.url);

/** Our descriptions, by the definition ids their variants cover. */
export async function descriptions() {
  const found = new Map();
  for (const file of (await readdir(modules)).filter(name => name.endsWith('.json'))) {
    const description = JSON.parse(await readFile(new URL(file, modules), 'utf8'));
    for (const id of Object.keys(description.variants)) found.set(id, description);
  }
  return found;
}
