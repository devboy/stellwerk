import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import { portsOfBuild } from './src/agent/wire/protocol.ts';
import { contentSecurityPolicy } from './tools/csp.ts';
import { interfacePixels } from './tools/interfacePixels.ts';
import { licences } from './tools/licences/plugin.ts';
import { linkPreview } from './tools/linkPreview.ts';
import { openingStill } from './tools/openingStill.ts';
import { startScreen } from './tools/startScreen.ts';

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

/**
 * What the fetched `wall` branch hangs in the studio; without it, nothing. With OWN_WALL_ONLY only the makers' own, for
 * pictures of the app that are committed.
 */
function wallPictures() {
  const list = join(root, 'studio/wall/list.json');
  const listed = existsSync(list) ? readFileSync(list, 'utf8') : '[]';
  if (!process.env.OWN_WALL_ONLY) return listed;
  return JSON.stringify((JSON.parse(listed) as { ours?: boolean }[]).filter(({ ours }) => ours));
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

const { description, homepage, version } = JSON.parse(
  readFileSync(join(import.meta.dirname, 'package.json'), 'utf8'),
) as {
  /** What the app is, in the one sentence that says it everywhere. */
  description: string;
  homepage: string;
  version: string;
};

/** `--mode gear` builds the page to look at devices with instead of the app, which knows nothing of it. */
export default defineConfig(({ mode }) => ({
  build: mode === 'gear' ? { rollupOptions: { input: join(import.meta.dirname, 'gear.html') } } : {},
  css: { postcss: { plugins: [interfacePixels()] } },
  define: {
    __ASSET_VERSION__: JSON.stringify(publicVersion()),
    __PUBLIC_PAGE__: JSON.stringify(homepage),
    __APP_DESCRIPTION__: JSON.stringify(description),
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
    __WALL_PICTURES__: wallPictures(),
  },
  worker: { format: 'es' },
  plugins: [
    licences(),
    startScreen(description),
    openingStill(),
    linkPreview(homepage, description),
    contentSecurityPolicy(portsOfBuild(process.env.VITE_TEST_HOOKS, process.env.VITE_AGENT_PORTS)),
  ],
}));
