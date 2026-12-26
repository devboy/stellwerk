// Usage: node tools/faceplates/draw.mjs <out dir> [options] [module id, module/faceplate or gear id.top or .back…]
//
// For every described face of data/library and data/gear, or only those named: writes <id>.svg and <id>.png and lists what is wrong:
// lettering that touches lettering, hardware, lines or frames, parts without a label, and rules that fit nothing.
//
//   --photos dir       puts the drawing next to the module's photograph, taken from that project folder, in
//                      <id>.compare.png
//   --grid             lays a 5 mm grid over the comparison
//   --zoom x,y,w,h     writes <id>.zoom.png too: that region of both, in millimetres, large, under a 1 mm grid
//   --parts            lists the module's jacks and controls
//   --all              draws faces without a description too, from the library alone
//   --set              puts all drawings side by side in set.png
//   --overview file    writes every photograph beside its drawing into one small sheet (.png or .webp)
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { HP_MM } from '../../web/src/generated/contracts.ts';
import { compose } from './compose.mjs';
import { descriptions } from './descriptions.mjs';
import { faces, gear, gearFaces, modules } from './library.mjs';
import { render } from './render.mjs';
import { overview, sheet } from './sheet.mjs';

/** Sharp enough to judge small print. */
const PX_PER_MM = 20;
const ZOOM_WIDTH_PX = 1500;
const SET_WIDTH_PX = 8000;

const {
  values,
  positionals: [out, ...wanted],
} = parseArgs({
  allowPositionals: true,
  options: {
    photos: { type: 'string' },
    all: { type: 'boolean' },
    grid: { type: 'boolean' },
    parts: { type: 'boolean' },
    set: { type: 'boolean' },
    zoom: { type: 'string' },
    overview: { type: 'string' },
  },
});
if (!out)
  throw new Error(
    'Usage: draw.mjs <out dir> [--photos dir] [--grid] [--zoom x,y,w,h] [--parts] [--all] [--set] [--overview file] [module id…]',
  );
const data = fileURLToPath(new URL('../../data', import.meta.url));
const project = values.photos && JSON.parse(await readFile(path.join(values.photos, 'project.json'), 'utf8'));
await mkdir(out, { recursive: true });

/** The photograph of a face, from the uploads of the project that has it. */
function photo({ id, defaultVariant }) {
  const own = project?.definitions.find(definition => definition.id === id);
  const asset = own?.variants?.find(variant => variant.id === defaultVariant)?.panelAsset ?? own?.panelAsset;
  if (!asset?.path) return undefined;
  const file = path.join(values.photos, 'panel-assets', path.basename(asset.path));
  return existsSync(file) ? file : undefined;
}

const drawn = [],
  pairs = [];
const all = [
  ...faces(await modules([path.join(data, 'library')]), await descriptions()),
  ...gearFaces(await gear(path.join(data, 'gear')), await descriptions('gear')),
];
for (const { key, look, definition, description } of all) {
  if (wanted.length ? !wanted.includes(key) && !wanted.includes(definition.id) : !values.all && !description) continue;
  const width = definition.hp * HP_MM,
    height = definition.panelHeightMm;
  const { svg, plate, issues, dropped } = compose(definition, description, look);
  const file = path.join(out, key.replaceAll('/', '--')),
    panel = { file: `${file}.png`, width, height };
  await writeFile(`${file}.svg`, svg);
  await render(svg, panel.file, PX_PER_MM, plate);
  drawn.push(panel);

  if (values.parts)
    for (const part of plate.parts)
      console.log(
        `${key}: ${part.shape} ${part.id} at ${part.x} ${part.y} d ${part.d?.toFixed(1) ?? 'slot'}, "${part.name}"`,
      );
  const photograph = photo(definition),
    both = photograph && [{ ...panel, file: photograph }, panel];
  if (both) await sheet(`${file}.compare.png`, both, { pxPerMm: PX_PER_MM, step: values.grid ? 5 : undefined });
  pairs.push(both ?? [panel]);
  if (both && values.zoom) {
    const [x, y, w, h] = values.zoom.split(',').map(Number);
    await sheet(`${file}.zoom.png`, both, {
      pxPerMm: Math.min(80, ZOOM_WIDTH_PX / (w * 2)),
      region: { x, y, width: w, height: h },
      step: 1,
    });
  }
  if (description)
    console.log(
      issues.length ? issues.map(issue => `${key}: ${issue}`).join('\n') : `${key}: no overlapping or missing labels`,
    );
  else if (dropped)
    console.log(`${key}: no room for ${dropped} of ${definition.ports.length + definition.controls.length} names`);
}
if (values.set)
  await sheet(path.join(out, 'set.png'), drawn, {
    pxPerMm: Math.min(PX_PER_MM, SET_WIDTH_PX / drawn.reduce((sum, panel) => sum + panel.width, 0)),
  });
if (values.overview) await overview(values.overview, pairs);
