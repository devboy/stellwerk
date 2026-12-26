import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compose } from './compose.mjs';
import { descriptions } from './descriptions.mjs';
import { gear, gearFaces } from './library.mjs';
import { mirrored } from './mirrored.mjs';

const devices = await gear(fileURLToPath(new URL('../../data/gear', import.meta.url))),
  described = await descriptions('gear');

test('every side of every device is described, with nothing overlapping or unnamed, and without ornament', () => {
  assert.ok(devices.length);
  for (const { key, look, definition, description } of gearFaces(devices, described)) {
    assert.ok(description, `${key} has no description`);
    assert.deepEqual(compose(definition, description, look).issues, [], key);
    assert.equal(description.motifs, undefined, key);
  }
});

test('the raised back has every jack straight above its place and its words the right way round', () => {
  for (const device of devices) {
    const faces = new Map(gearFaces([device], described).map(face => [face.key, face])),
      behind = faces.get(`${device.id}.back`),
      raised = faces.get(`${device.id}.raised`);
    const there = ({ definition, description, look }) =>
      new Map(compose(definition, description, look).plate.parts.map(({ id, x, y }) => [id, [x, y]]));
    const mirrored = there(raised);
    for (const [id, [x, y]] of there(behind)) {
      const [across, down] = mirrored.get(id);
      assert.ok(Math.abs(across - (device.body.widthMm - x)) < 1e-9 && down === y, `${device.id} ${id}`);
    }
    assert.ok(!/scale\(-1/.test(compose(raised.definition, raised.description, raised.look).svg));
  }
});

test('what is printed upside down on a back is upright once that is folded up', () => {
  const [line] = mirrored({ print: [{ text: 'IN', at: [30, 8], align: 'start', rotate: 180 }] }, 100).print;
  assert.deepEqual([line.at, line.rotate % 360, line.align], [[70, 8], 0, 'start']);
  const [upright] = mirrored({ print: [{ text: 'IN', at: [30, 8], align: 'start' }] }, 100).print;
  assert.deepEqual([upright.at, upright.rotate, upright.align], [[70, 8], undefined, 'end']);
});

test('a keyboard is drawn with every key, and lettering that runs into it is told', () => {
  const definition = {
    id: 'a/b.top',
    manufacturer: 'A',
    model: 'B',
    hp: 80,
    panelHeightMm: 200,
    ports: [],
    controls: [],
    screws: [],
    keyboard: { first: 'C', keys: 25, x: 30, y: 60, widthMm: 330, whiteMm: 145, blackMm: 90, whiteColor: '#fffff1' },
  };
  const { svg, bare, issues } = compose(definition, {
    title: false,
    sign: false,
    print: [
      { text: 'ON THE KEYS', at: [100, 100], cap: 3, length: 20 },
      { text: 'ABOVE', at: [100, 40], cap: 3, length: 12 },
    ],
  });
  assert.equal(svg.split('#fffff1').length - 1, 15);
  assert.ok(!bare.includes('#fffff1'));
  assert.deepEqual(
    issues.map(issue => issue.replace(/ at [\d. ]+/, ' ')),
    ['"ON THE KEYS" runs into the keyboard'],
  );
});
