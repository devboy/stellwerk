#!/usr/bin/env node
// Takes corrections into the public library, and says what changed and what it left alone. Running it again changes
// nothing more.
//
//   node tools/library-fixes.mjs <fixes.json> [--apply]
//
// A correction is { id, variant, part, field, old, new }: the module, its faceplate if not the default, the id of a jack or
// control (null for the module itself), one of its values, what it was taken to be and what it is.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';

/** What a faceplate may have of its own; everything else is the same hardware behind each. */
const ON_THE_FACE = ['xMm', 'yMm', 'color'];

/** The values a correction sets, as the library names them; nothing where the library has no such thing. */
function valuesOf({ field, new: value }) {
  const pair = (first, second) =>
    Array.isArray(value) && value.length === 2 && value.every(size => size > 0)
      ? { [first]: value[0], [second]: value[1] }
      : undefined;
  switch (field) {
    case 'keySizeMm': {
      const keycap = pair('widthMm', 'heightMm');
      return keycap && { keycap };
    }
    case 'capMm':
      return pair('capWidthMm', 'capLengthMm');
    case 'physicalType':
      return value === 'din-5' ? { socket: 'din' } : undefined;
    case 'diameterMm':
    case 'travelMm':
    case 'xMm':
    case 'yMm':
    case 'color':
    case 'screens':
    case 'model':
      return { [field]: value };
    default:
      return undefined;
  }
}

/** Splits off the corrections that contradict each other: several new values for one and the same thing. */
export function agreeing(fixes) {
  const at = ({ id, variant, part, field }) =>
    [id, part, field, ON_THE_FACE.includes(field) ? variant : undefined].join(' ');
  const values = new Map();
  for (const fix of fixes) values.set(at(fix), (values.get(at(fix)) ?? new Set()).add(JSON.stringify(fix.new)));
  return {
    agreed: fixes.filter(fix => values.get(at(fix)).size === 1),
    disputed: [...values]
      .filter(([, said]) => said.size > 1)
      .map(([name, said]) => `${name.trim()}: corrections disagree (${[...said].join(' or ')})`),
  };
}

/**
 * Makes one correction to a module. A faceplate that is not the default keeps its own places and colours. Gives the lines
 * of what changed and of what was left alone.
 */
export function correct(module, fix) {
  const { variant } = fix;
  const changed = [],
    left = [],
    values = valuesOf(fix),
    name = `${module.id} ${fix.part ?? ''} ${fix.field}`;
  if (!values) return { changed, left: [`${name}: the library has no such value (${JSON.stringify(fix.new)})`] };
  const group =
    fix.part === null
      ? undefined
      : ['ports', 'controls'].find(group => module[group].some(({ id }) => id === fix.part));
  if (fix.part !== null && !group) return { changed, left: [`${name}: no jack or control is called that`] };
  const part = group ? module[group].find(({ id }) => id === fix.part) : module;
  const look =
    group && variant && variant !== module.defaultVariant
      ? module.variants?.find(({ id }) => id === variant)
      : undefined;
  for (const [field, value] of Object.entries(values)) {
    const onLook = look && ON_THE_FACE.includes(field),
      before = (onLook ? look[group]?.[fix.part]?.[field] : undefined) ?? part[field];
    if (same(before, value)) continue;
    // Without a value on either side there is nothing that could speak against the correction.
    if (before !== undefined && field === fix.field && fix.old !== null && !same(before, fix.old)) {
      left.push(`${name}: the library says ${JSON.stringify(before)}, not ${JSON.stringify(fix.old)}`);
      continue;
    }
    if (onLook) ((look[group] ??= {})[fix.part] ??= {})[field] = value;
    else part[field] = value;
    changed.push(
      `${module.id}${onLook ? `/${variant}` : ''} ${fix.part ?? ''} ${field}: ${JSON.stringify(before ?? null)} -> ${JSON.stringify(value)}`,
    );
  }
  return { changed, left };
}

async function main(args) {
  const apply = args.includes('--apply'),
    [fixesFile] = args.filter(arg => arg !== '--apply');
  if (!fixesFile) throw new Error('usage: library-fixes.mjs <fixes.json> [--apply]');
  const json = async file => JSON.parse(await readFile(file, 'utf8'));
  const library = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/library');
  const modules = new Map(),
    { agreed, disputed } = agreeing(await json(fixesFile));
  const changed = [],
    left = [...disputed];
  for (const fix of agreed) {
    const file = path.join(library, fix.id, 'module.json');
    if (!modules.has(file)) modules.set(file, await json(file).catch(() => undefined));
    const module = modules.get(file);
    const result = module ? correct(module, fix) : { changed: [], left: [`${fix.id}: the library has no such module`] };
    changed.push(...result.changed);
    left.push(...result.left);
  }
  if (apply)
    await Promise.all(
      [...modules]
        .filter(([, module]) => module)
        .map(([file, module]) => writeFile(file, `${JSON.stringify(module, null, 2)}\n`)),
    );
  console.log(
    [
      `${apply ? 'Changed' : 'Would change'} (${changed.length}):`,
      ...changed,
      `Left alone (${left.length}):`,
      ...left,
    ].join('\n'),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
