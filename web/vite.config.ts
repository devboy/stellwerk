import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import { contentSecurityPolicy } from './tools/csp.ts';
import { interfacePixels } from './tools/interfacePixels.ts';
import { licences } from './tools/licences/plugin.ts';
import { openingStill } from './tools/openingStill.ts';

const root = join(import.meta.dirname, 'public');

/** One hash over everything in public/, so its files can be cached for good and still change with the next build. */
function publicVersion() {
  const hash = createHash('sha256');
  for (const name of readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .sort())
    hash.update(name.slice(root.length)).update(readFileSync(name));
  return hash.digest('hex').slice(0, 12);
}

/** The commit that is built, so that the source offered is the source that runs; empty in a copy without history. */
function commit() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

// None is committed; a build may put drawn faces there.
const shippedPanels = existsSync(join(root, 'panels'))
  ? readdirSync(join(root, 'panels')).map(name => `panels/${name}`)
  : [];
const { homepage, version } = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8')) as {
  homepage: string;
  version: string;
};

export default defineConfig({
  css: { postcss: { plugins: [interfacePixels()] } },
  define: {
    __ASSET_VERSION__: JSON.stringify(publicVersion()),
    __SHIPPED_PANELS__: JSON.stringify(shippedPanels),
    __PUBLIC_PAGE__: JSON.stringify(homepage),
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
  },
  worker: { format: 'es' },
  // `make site PUBLIC=1` sets PUBLIC for the page that shows the demonstration rack to anyone.
  plugins: [licences(), openingStill(process.env.PUBLIC === '1'), contentSecurityPolicy()],
});
