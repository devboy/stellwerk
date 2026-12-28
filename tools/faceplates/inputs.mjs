// The files that decide what a drawn face looks like. A file the drawing takes in and this list leaves out would keep
// old pictures: inputs.test.mjs holds it against the imports. Run as a program, it prints one hash of them and of the
// facts and descriptions of all faces, under which CI keeps the drawn ones.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const own = fileURLToPath(new URL('.', import.meta.url));
/** Draws sheets to look at, which is no part of the pictures. */
const ASIDE = ['draw.mjs', 'sheet.mjs'];

const APP = [
  'web/src/generated/contracts.ts',
  'web/src/hardware/concentricControls.ts',
  'web/src/hardware/controlFootprint.ts',
  'web/src/hardware/controlOutline.ts',
  'web/src/hardware/controlPhysicalType.ts',
  'web/src/hardware/controlPose.ts',
  'web/src/hardware/gearFace.ts',
  'web/src/hardware/hardwareColor.ts',
  'web/src/hardware/panelImageMapping.ts',
  'web/src/hardware/panelPoint.ts',
  'web/src/hardware/panelScrews.ts',
  'web/src/hardware/physicalControlBinding.ts',
  'web/src/hardware/pianoKeys.ts',
  'web/src/hardware/socketShapes.ts',
  'web/src/model/moduleLook.ts',
  'web/src/rack3d/panelTexture.ts',
  'web/src/design/fonts/StellwerkSans.woff2',
  // It stands for the versions of resvg, sharp and fontkit.
  'web/package-lock.json',
];

/** As paths from the root of the repository. */
export async function codeFiles() {
  const tool = (await readdir(own, { recursive: true }))
    .filter(name => name.endsWith('.mjs') && !name.endsWith('.test.mjs') && !ASIDE.includes(name))
    .map(name => `tools/faceplates/${name.replaceAll('\\', '/')}`);
  return [...tool.sort(), ...APP];
}

/** The facts of the modules and the gear, and what is written down about how they look. */
async function faceFiles() {
  const found = await Promise.all(
    ['data/library', 'data/gear', 'tools/faceplates'].map(async folder =>
      (await readdir(new URL(`../../${folder}/`, import.meta.url), { recursive: true }))
        .filter(name => name.endsWith('.json'))
        .map(name => `${folder}/${name.replaceAll('\\', '/')}`),
    ),
  );
  return found.flat().sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const hash = createHash('sha256');
  for (const file of [...(await codeFiles()), ...(await faceFiles())])
    hash.update(file).update(await readFile(new URL(`../../${file}`, import.meta.url)));
  console.log(hash.digest('hex'));
}
