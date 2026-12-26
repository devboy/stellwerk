// The faces there are to draw: every look of every module of the library, with the description that covers it.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { gearSides, gearFace } from '../../web/src/hardware/gearFace.ts';
import { mirrored } from './mirrored.mjs';
import { withPanel } from '../../web/src/model/moduleLook.ts';

/** Everything of this name in the folders, a later folder over an earlier one. */
async function collected(folders, file) {
  const found = new Map();
  for (const folder of folders) {
    for (const name of await readdir(folder, { recursive: true })) {
      if (path.basename(name) !== file || name.startsWith(`cases${path.sep}`)) continue;
      const content = JSON.parse(await readFile(path.join(folder, name), 'utf8'));
      found.set(content.id, content);
    }
  }
  return [...found.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

export const modules = folders => collected(folders, 'module.json');
export const gear = folder => collected([folder], 'gear.json');

/** The sides of every device, each drawn as the panel of a module. */
export const gearFaces = (devices, described) =>
  devices.flatMap(device =>
    gearSides(device).map(side => {
      const definition = gearFace(device, side),
        look = side === 'raised' ? `${device.id}.back` : definition.id,
        description = described.get(look);
      return {
        key: definition.id,
        look,
        definition,
        description: side === 'raised' && description ? mirrored(description, device.body.widthMm) : description,
      };
    }),
  );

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
