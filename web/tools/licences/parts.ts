import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Something of others that is shipped, with the texts its licence asks to pass on. */
export type Part = { name: string; texts: string[] };

const web = join(import.meta.dirname, '../..');
const root = join(web, '..');
const read = (...path: string[]) => readFileSync(join(...path), 'utf8').trim();

function licenceFiles(folder: string) {
  const texts = readdirSync(folder)
    .filter(name => /^(licen[cs]e|notice|copying)/i.test(name))
    .sort()
    .map(name => read(folder, name));
  if (!texts.length) throw new Error(`No licence file in ${folder}`);
  return texts;
}

export const fonts = (): Part[] => [
  { name: 'Stellwerk Sans, a renamed Mona Sans', texts: [read(web, 'src/design/fonts/OFL.txt')] },
];

/** The pictures of the `wall` branch come with their own credits. */
export const studio = (): Part[] => [
  { name: 'Materials and objects of the studio', texts: [read(web, 'public/studio/CREDITS.md')] },
  ...(existsSync(join(web, 'public/studio/wall/CREDITS.md'))
    ? [{ name: 'Pictures on the studio wall', texts: [read(web, 'public/studio/wall/CREDITS.md')] }]
    : []),
];

export function npmPackages(): Part[] {
  const lock: { packages: Record<string, { version: string; dev?: boolean }> } = JSON.parse(
    read(web, 'package-lock.json'),
  );
  return Object.entries(lock.packages)
    .filter(([path, { dev }]) => path && !dev)
    .map(([path, { version }]) => ({
      name: `${path.replace(/^.*node_modules\//, '')} ${version}`,
      texts: licenceFiles(join(web, path)),
    }));
}

/** Go itself and the modules compiled into the program that runs the rules: in the browser, or else on the server. */
export function goPackages(): Part[] {
  const inBrowser = existsSync(join(root, 'cmd/stellwerk-wasm'));
  const env = inBrowser ? { ...process.env, GOOS: 'js', GOARCH: 'wasm' } : process.env;
  const go = (...args: string[]) => execFileSync('go', args, { cwd: root, env, encoding: 'utf8' }).trim();
  const listed = go(
    'list',
    '-deps',
    '-f',
    '{{with .Module}}{{if not .Main}}{{.Path}} {{.Version}}\t{{.Dir}}{{end}}{{end}}',
    inBrowser ? './cmd/stellwerk-wasm' : './cmd/stellwerk',
  );
  const modules = [...new Set(listed.split('\n').filter(Boolean))].map(line => {
    const [name, folder] = line.split('\t');
    return { name, texts: licenceFiles(folder) };
  });
  return [
    {
      name: `Go (${go('env', 'GOVERSION')}), its runtime and standard library`,
      texts: [read(go('env', 'GOROOT'), 'LICENSE')],
    },
    ...modules,
  ];
}

/** Licences that only name the Apache License still ask for a copy of it. */
export function apacheText(parts: Part[]): Part[] {
  const texts = parts.flatMap(part => part.texts);
  const named =
    texts.some(text => text.includes('Apache License, Version 2.0')) &&
    !texts.some(text => text.includes('TERMS AND CONDITIONS FOR USE'));
  return named ? [{ name: 'Apache License 2.0', texts: [read(import.meta.dirname, 'Apache-2.0.txt')] }] : [];
}

export const ownLicence = () => read(root, 'LICENSE');
