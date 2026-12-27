#!/usr/bin/env node
// Puts the built files of the version that is online beside the new ones, so that a page still open from it finds the
// parts it loads later. Each build lists its own files in assets.json, so they stay for one release and no longer.
//
// Usage: node tools/release/keepPreviousAssets.mjs <site dir>
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [site] = process.argv.slice(2);
const { homepage } = JSON.parse(await readFile(new URL('../../web/package.json', import.meta.url), 'utf8'));
const own = await readdir(path.join(site, 'assets'));

async function online(file) {
  const answer = await fetch(new URL(file, homepage), { signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
}

// Nothing here may hold up a release: without them an old page asks to be reloaded.
try {
  const previous = JSON.parse(await online('assets.json')).filter(name => !own.includes(name));
  let bytes = 0;
  await Promise.all(
    previous.map(async name => {
      const content = await online(`assets/${path.basename(name)}`);
      bytes += content.length;
      await writeFile(path.join(site, 'assets', path.basename(name)), content);
    }),
  );
  console.log(`Kept ${previous.length} files of the version online, ${(bytes / 1e6).toFixed(1)} MB`);
} catch (error) {
  console.warn(`The files of the version online were not kept: ${error.message}`);
}
await writeFile(path.join(site, 'assets.json'), JSON.stringify(own));
