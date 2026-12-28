#!/usr/bin/env node
// Splits test files into parts that take about as long as each other, so that they can run side by side.
// Usage: node tools/ci/shards.mjs <part>/<parts> <file>…
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Seconds on GitHub's Linux machines. Only the balance depends on them: every file is in exactly one part. */
const SECONDS = {
  'removedDevice.smoke.ts': 50,
  'cableStand.smoke.ts': 75,
  'newVisitor.smoke.ts': 70,
  'browserMode.smoke.ts': 50,
  'deletedOwnRack.smoke.ts': 60,
  'flowBar.smoke.ts': 55,
  'cableHolder.smoke.ts': 32,
  'zoom.smoke.ts': 30,
  'zoomKept.smoke.ts': 18,
  'firstLook.smoke.ts': 105,
  'mainPaths.smoke.ts': 20,
  'phone.smoke.ts': 40,
  'racklessDesk.smoke.ts': 24,
  'deskPictureNames.smoke.ts': 25,
  'keptPlace.smoke.ts': 22,
  'deletedLastRack.smoke.ts': 15,
  'lateSteps.smoke.ts': 15,
  'plugMenu.smoke.ts': 15,
  'clearMenu.smoke.ts': 14,
  'deletedRack.smoke.ts': 10,
  'stillView.smoke.ts': 10,
  'ownRackOnDesk.smoke.ts': 7,
  'copiedCable.smoke.ts': 8,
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
