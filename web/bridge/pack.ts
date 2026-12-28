/**
 * Makes `<folder>/stellwerk-mcp.tgz`, the package that `npx -y <url, ./path or file:path>` runs: the bundle, a `bin`, the licences.
 * `node --experimental-strip-types web/bridge/pack.ts <folder>`
 */
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import manifest from '../package.json' with { type: 'json' };
import { bundle } from './bundle.ts';

const NAME = 'stellwerk-mcp';
const RULE = '='.repeat(72);

/** The licence texts of every package of which something went into the bundle. */
function thirdParty(moduleIds: readonly string[]) {
  const folders = moduleIds.flatMap(id => id.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0] ?? []);
  return [...new Set(folders)]
    .sort()
    .map(folder => {
      const { name, version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
      const texts = readdirSync(folder)
        .filter(file => /^(licen[cs]e|notice|copying)/i.test(file))
        .sort()
        .map(file => readFileSync(join(folder, file), 'utf8').trim());
      if (!texts.length) throw new Error(`No licence file in ${folder}`);
      return `${RULE}\n${name} ${version}\n${RULE}\n\n${texts.join('\n\n')}\n`;
    })
    .join('\n');
}

const out = resolve(process.argv[2] ?? join(import.meta.dirname, '../../build/bridge'));
const folder = join(out, 'package');
const program = `${NAME}.mjs`;
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });

const moduleIds = await bundle(join(import.meta.dirname, 'main.ts'), join(folder, program));
chmodSync(join(folder, program), 0o755);
writeFileSync(
  join(folder, 'package.json'),
  `${JSON.stringify(
    {
      name: NAME,
      version: manifest.version,
      description: 'Lets a coding agent patch in the Stellwerk page you have open (MCP server on stdio).',
      license: manifest.license,
      homepage: manifest.homepage,
      repository: manifest.repository,
      type: 'module',
      bin: { [NAME]: program },
      engines: { node: '>=22' },
    },
    null,
    2,
  )}\n`,
);
copyFileSync(join(import.meta.dirname, '../../LICENSE'), join(folder, 'LICENSE'));
writeFileSync(join(folder, 'THIRD-PARTY-LICENSES.txt'), thirdParty(moduleIds));

const packed = execFileSync('npm', ['pack', '--silent', '--pack-destination', out], { cwd: folder, encoding: 'utf8' });
renameSync(join(out, packed.trim()), join(out, `${NAME}.tgz`));
console.log(join(out, `${NAME}.tgz`));
