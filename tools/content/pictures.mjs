import { posix } from 'node:path';

const PICTURE = /\.(png|jpe?g|webp|gif|svg|avif|tiff?|bmp|heic|glb)$/i;
const CLEARED = new Set(['own', 'open-licence', 'maker']);
const FACE = /^(data\/library\/[^/]+\/[^/]+)(?:\/([^/]+))?\/(photo|drawing)\.\w+$/;

/** A face of a library module is recorded by its module.json: where it is from, and why it may be shown. */
function recordedFaces({ files, read }) {
  return files.filter(file => {
    const [, module, variant, kind] = FACE.exec(file) ?? [];
    if (!module || !files.includes(`${module}/module.json`)) return false;
    const definition = JSON.parse(read(`${module}/module.json`));
    const look = variant ? definition.variants?.find(({ id }) => id === variant) : definition;
    const asset = look?.[kind === 'photo' ? 'panelAsset' : 'drawing'];
    return Boolean((asset?.source?.url || asset?.source?.label) && CLEARED.has(asset.permission));
  });
}

/** Everything else is recorded in a CREDITS.md in its folder or above: a section per file, or per folder with its files in backticks. */
function creditedPictures({ files, read }) {
  return files
    .filter(file => posix.basename(file) === 'CREDITS.md')
    .flatMap(file =>
      read(file)
        .split(/^## /m)
        .slice(1)
        .filter(section => /^- Source: *\S/m.test(section) && /^- Licence: *\S/m.test(section))
        .flatMap(section => {
          const heading = posix.join(posix.dirname(file), section.split('\n', 1)[0].trim());
          return PICTURE.test(heading)
            ? [heading]
            : [...section.matchAll(/`([^`\n]+)`/g)].map(([, name]) => posix.join(heading, name));
        }),
    );
}

export function unrecordedPictures(repository) {
  const recorded = new Set([...recordedFaces(repository), ...creditedPictures(repository)]);
  return repository.files
    .filter(file => PICTURE.test(file) && !recorded.has(file))
    .map(file => ({ file, message: 'picture without an entry about its origin and permission' }));
}
