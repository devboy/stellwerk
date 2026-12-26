// The faces there are to draw: every look of every module of the library, with the description that covers it.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { withPanel } from '../../web/src/model/moduleLook.ts';

/** Every module of the library folders, a later folder over an earlier one. */
export async function modules(folders) {
  const found = new Map();
  for (const folder of folders) {
    for (const name of await readdir(folder, { recursive: true })) {
      if (path.basename(name) !== 'module.json' || name.startsWith(`cases${path.sep}`)) continue;
      const definition = JSON.parse(await readFile(path.join(folder, name), 'utf8'));
      found.set(definition.id, definition);
    }
  }
  return [...found.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Every look there is to draw, by the name the app asks for it. */
export function faces(library, described) {
  return library.flatMap(definition =>
    definition.variants?.length
      ? definition.variants.map(({ id }) => {
          const look = `${definition.id}/${id}`;
          // The default look may be described under the module's own name.
          const name = !described.has(look) && id === definition.defaultVariant ? definition.id : look;
          return { key: look, look: name, definition: withPanel(definition, id), description: described.get(name) };
        })
      : [{ key: definition.id, look: definition.id, definition, description: described.get(definition.id) }],
  );
}
