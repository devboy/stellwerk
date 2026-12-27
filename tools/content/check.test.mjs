import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

test('a picture needs an entry with origin and licence', () => {
  const checked = checkContent(
    repository({
      'data/library/maker/one/module.json': '{}',
      'data/library/maker/one/photo.webp': '',
      'studio/CREDITS.md':
        '## desk\n- Source: https://a.example\n- Licence: CC0 1.0\n\n- `color.jpg`\n\n## logo.svg\n- Source: ours\n',
      'studio/desk/color.jpg': '',
      'studio/logo.svg': '',
    }),
  );
  assert.deepEqual(
    checked.map(line => line.split(': ')[1]),
    ['data/library/maker/one/photo.webp', 'studio/logo.svg'],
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

test('a field given twice in one object of the data is found, one of two objects is not', () => {
  const twice = '{"aliases": ["a"], "ports": [{"id": "x"}, {"id": "y"}], "aliases": ["b"]}';
  const checked = checkContent(
    repository({
      'data/library/maker/one/module.json': twice,
      'data/examples/one/rack.json': '{"a": "a: {", "b": {"a": 1}}',
    }),
  );
  assert.deepEqual(checked, [
    'fields: data/library/maker/one/module.json: the field "aliases" is given twice in one object',
  ]);
});

test('a committed picture of the app may only have been drawn with the own wall pictures', () => {
  const picture = 'web/tools/preview.jpg',
    record = (sha256, ...wall) => JSON.stringify({ sha256, wall }),
    now = createHash('sha256').update('drawn').digest('hex');
  const problems = beside =>
    checkContent(repository({ [picture]: 'drawn', ...beside })).filter(line => line.startsWith('renderings')).length;
  const drawn = text => ({ [`${picture}.drawn.json`]: text });
  assert.equal(problems(drawn(record(now, { file: 'ours.webp', group: 'own-gigs' }))), 0);
  assert.equal(problems(drawn(record(now, { file: 'theirs.webp', group: 'club' }))), 1);
  assert.equal(problems(drawn(record(now, { file: 'theirs.webp' }))), 1);
  assert.equal(problems(drawn(record('0', ...[]))), 1);
  assert.equal(problems({}), 1);
});
