#!/usr/bin/env node
// Splits test files into parts that take about as long as each other, so that they can run side by side.
// Usage: node tools/ci/shards.mjs <part>/<parts> <file>…
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Seconds on GitHub's Linux machines. Only the balance depends on them: every file is in exactly one part. */
const SECONDS = {
  'removedDevice.smoke.ts': 185,
  'cableStand.smoke.ts': 120,
  'mainPaths.smoke.ts': 125,
  'browserMode.smoke.ts': 100,
  'flowBar.smoke.ts': 80,
  'cableHolder.smoke.ts': 75,
  'zoom.smoke.ts': 65,
  'phone.smoke.ts': 40,
  'racklessDesk.smoke.ts': 32,
  'deletedLastRack.smoke.ts': 26,
  'deletedRack.smoke.ts': 17,
  'stillView.smoke.ts': 14,
  'ownRackOnDesk.smoke.ts': 12,
  'copiedCable.smoke.ts': 10,
};
/** What a file takes that is not named above; most are short. */
const ANY = 10;
const seconds = file => SECONDS[basename(file)] ?? ANY;

/** The longest first, each into the part that has the least so far. */
export function shards(files, parts) {
  const split = Array.from({ length: parts }, () => ({ seconds: 0, files: [] }));
  for (const file of [...files].sort((a, b) => seconds(b) - seconds(a) || a.localeCompare(b))) {
    const least = split.reduce((found, part) => (part.seconds < found.seconds ? part : found));
    least.files.push(file);
    least.seconds += seconds(file);
  }
  return split.map(part => part.files);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [which, ...files] = process.argv.slice(2);
  const [part, parts] = which.split('/').map(Number);
  const mine = shards(files, parts)[part - 1];
  // Given no file, `node --test` would look for tests of its own.
  if (!mine?.length) throw new Error(`nothing in part ${which} of ${files.length} file(s)`);
  console.log(mine.join(' '));
}
