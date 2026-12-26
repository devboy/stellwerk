// Our own ornaments, for panels whose character is more than their labels. None follows a maker's artwork: each takes
// only its colour, density and direction from the panel it stands for. All are deterministic. Each file in motifs/ that
// has a default export is one, called by the file's name, so that drawing a new module never edits another's.
import { readdir } from 'node:fs/promises';

const folder = new URL('motifs/', import.meta.url);
const MOTIFS = Object.fromEntries(
  await Promise.all(
    (await readdir(folder))
      .filter(name => name.endsWith('.mjs'))
      .map(async name => [name.slice(0, -4), (await import(new URL(name, folder))).default]),
  ),
);

export function drawMotifs(plate, motifs, keepouts) {
  return motifs
    .map(motif => {
      if (!MOTIFS[motif.motif]) throw new Error(`${plate.id}: no motif called ${motif.motif}`);
      return MOTIFS[motif.motif](plate, motif, keepouts);
    })
    .join('');
}
