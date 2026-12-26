import assert from 'node:assert/strict';
import test from 'node:test';
import { checkContent } from './rules.mjs';

const repository = (contents, privateWords = []) => ({
  files: Object.keys(contents),
  privateWords,
  read: file => contents[file].toString(),
  bytes: file => Buffer.from(contents[file]),
});
const found = checked => checked.map(line => line.split(': ').slice(0, 2).join(' '));
// Put together here, so that this file passes the rules it tests.
const home = ['', 'Users', 'ann', ''].join('/');
const site = ['modulargrid', 'net'].join('.');
const mail = ['ann', 'mail.invalid'].join('@');
const token = `ghp_${'a1'.repeat(18)}`;

test('a picture needs an entry with origin and permission', () => {
  const face = (permission, source = { url: 'https://maker.example', label: 'Press picture' }) => ({
    path: 'panels/x.png',
    permission,
    source,
  });
  const checked = checkContent(
    repository({
      'data/library/maker/one/module.json': JSON.stringify({
        panelAsset: face('maker'),
        variants: [
          { id: 'black', panelAsset: face('unclear') },
          { id: 'red', drawing: face('own', {}) },
        ],
      }),
      'data/library/maker/one/photo.webp': '',
      'data/library/maker/one/black/photo.png': '',
      'data/library/maker/one/red/drawing.svg': '',
      'data/library/maker/two/photo.png': '',
      'studio/CREDITS.md':
        '## desk\n- Source: https://a.example\n- Licence: CC0 1.0\n\n- `color.jpg`\n\n## logo.svg\n- Source: ours\n',
      'studio/desk/color.jpg': '',
      'studio/logo.svg': '',
    }),
  );
  assert.deepEqual(
    checked.map(line => line.split(': ')[1]),
    [
      'data/library/maker/one/black/photo.png',
      'data/library/maker/one/red/drawing.svg',
      'data/library/maker/two/photo.png',
      'studio/logo.svg',
    ],
  );
});

test('paths of a computer are found in any file, and only the import of an export names its site', () => {
  assert.deepEqual(
    found(
      checkContent(
        repository({
          'notes.md': `see ${home}case.json, not https://example.com/home/page/`,
          'model.bin': `\0\0${home}model.blend`,
          'data/module.yaml': `url: https://${site}/e/module`,
          'web/src/other.ts': `const from = 'https://${site}/';`,
          'internal/modulargridcsv/csv.go': `// an export from ${site}`,
        }),
      ),
    ),
    ['paths notes.md', 'paths model.bin', 'sources data/module.yaml', 'sources web/src/other.ts'],
  );
});

test('mail addresses, keys and the words of the private list are found', () => {
  assert.deepEqual(
    found(
      checkContent(
        repository(
          {
            'a.md': `write to ${mail}, not to 12+ann@users.noreply.github.com or ann@example.com`,
            'b.ts': `const key = '${token}';`,
            'c.go': '// the rack Harbour',
          },
          ['\\bHarbour\\b'],
        ),
      ),
    ),
    ['mail a.md', 'secrets b.ts', 'private c.go'],
  );
});

test('a picture with what a camera or an editor wrote into it is found', () => {
  const jpeg = marker => Buffer.from([0xff, 0xd8, 0xff, marker, 0, 4, 0, 0, 0xff, 0xda]);
  const png = type =>
    Buffer.concat([
      Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from(type),
      Buffer.alloc(4),
    ]);
  assert.deepEqual(
    found(
      checkContent(
        repository({
          'studio/CREDITS.md': ['camera.jpg', 'plain.jpg', 'edited.png', 'plain.png', 'drawn.svg']
            .map(name => `## ${name}\n- Source: ours\n- Licence: CC0 1.0\n`)
            .join(''),
          'studio/camera.jpg': jpeg(0xe1),
          'studio/plain.jpg': jpeg(0xe0),
          'studio/edited.png': png('tEXt'),
          'studio/plain.png': png('IDAT'),
          'studio/drawn.svg': '<svg><metadata>ann</metadata></svg>',
        }),
      ),
    ),
    ['metadata studio/camera.jpg', 'metadata studio/edited.png', 'metadata studio/drawn.svg'],
  );
});
