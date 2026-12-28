// The files that decide what a drawn face looks like, besides the face's own facts and description. A file the
// drawing takes in and this list leaves out would keep old pictures: inputs.test.mjs holds it against the imports.
import { readdir } from 'node:fs/promises';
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
