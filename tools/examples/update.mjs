#!/usr/bin/env node
// Writes an example from racks and a desk as the app answers them, without what is only their owner's.
//
//   node tools/examples/update.mjs data/examples/<name> --desk <desks.json> \
//     --rack <id on the desk>=<rack.json>,<short name>,<name> [--rack …] [--instead <module>=<module>] [--desk-notes] \
//     [--cable <id on the desk>=<module>.<jack>,<module>.<jack>,<colour> …]
//
// A rack file is the answer of /api/project or /api/planning/versions/<id>/project, the desk file that of /api/desks.
// The first rack is the one an example opens with. The short name stands before every id in its rack. `--instead` names
// the module of the library for one that is only here. `--desk-notes` takes the notes on the cables of the desk along,
// which are otherwise their owner's: read them first. `--cable` patches one more into a rack, with the modules as its file
// calls them, for a cable the rack should have and does not. Nothing is written while something it uses is not in data/.
import { existsSync } from 'node:fs';
import { glob, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { cleanDesk, cleanRack, lacking, rackIds, withCables } from './clean.mjs';

const json = async file => JSON.parse(await readFile(file, 'utf8'));
const pair = text => {
  const at = text.indexOf('=');
  return [text.slice(0, at), text.slice(at + 1)];
};

async function shipped(pattern, entry) {
  const found = new Map();
  for await (const file of glob(pattern)) {
    const item = await json(file);
    found.set(item.id, entry(item));
  }
  return found;
}

/** The ids of all jacks of a device, whichever side they are on. */
const jacksOf = device =>
  new Set(Object.values(device).flatMap(side => (Array.isArray(side?.ports) ? side.ports.map(({ id }) => id) : [])));

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    desk: { type: 'string' },
    rack: { type: 'string', multiple: true },
    instead: { type: 'string', multiple: true, default: [] },
    'desk-notes': { type: 'boolean', default: false },
    cable: { type: 'string', multiple: true, default: [] },
  },
});
const [folder] = positionals;
if (!folder || !values.desk || !values.rack) {
  console.error(
    'It takes the folder of the example, --desk and at least one --rack; how is said at the top of the file.',
  );
  process.exit(2);
}

const library = await shipped('data/library/*/*/module.json', module => module),
  gear = await shipped('data/gear/*/*/gear.json', jacksOf),
  instead = new Map(values.instead.map(pair)),
  more = values.cable.map(pair);
const asked = values.rack.map(text => {
  const [own, rest] = pair(text),
    [file, short, ...name] = rest.split(',');
  return { own, file, short, name: name.join(',') };
});
const ids = rackIds(asked.map(({ short }) => short));
const racks = await Promise.all(
  asked.map(async ({ own, file, short, name }, index) => {
    const answer = await json(file),
      id = ids[index],
      target = path.join(folder, `${id}.json`);
    const known = existsSync(target) ? await json(target) : undefined;
    const added = more.filter(([rack]) => rack === own).map(([, cable]) => cable),
      patched = withCables(answer.project ?? answer, added);
    return { own, id, target, ...cleanRack(patched, { short, name, known, library, instead }) };
  }),
);
const answer = await json(values.desk),
  desks = answer.desks?.map(({ desk }) => desk) ?? [answer],
  own = desks.find(({ things }) => racks.every(rack => things.some(thing => thing.rack === rack.own)));
if (!own) throw new Error('No desk has all of these racks');
const desk = cleanDesk(own, new Map(racks.map(rack => [rack.own, rack])), { notes: values['desk-notes'] });

const missing = lacking({ racks, desk }, library, gear);
if (missing.length) {
  console.error(`Nothing was written. Not in data/ yet:\n${missing.map(line => `  ${line}`).join('\n')}`);
  process.exit(1);
}
const write = (file, content) => writeFile(file, `${JSON.stringify(content, null, 2)}\n`);
await Promise.all([
  ...racks.map(({ target, rack }) => write(target, rack)),
  write(path.join(folder, 'desk.json'), desk),
]);
for (const { rack } of racks)
  console.log(`${rack.name}: ${rack.instances.length} modules, ${rack.patch.connections.length} cables`);
console.log(`Desk: ${desk.things.length - racks.length} devices, ${desk.cables.length} cables`);
