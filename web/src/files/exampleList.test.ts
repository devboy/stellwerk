import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addExample, exampleItems } from './exampleList.ts';

const example = {
  link: '',
  description: 'Two voices.',
  racks: 1,
  modules: 12,
  devices: 0,
};

test('an example says how much it holds, by its devices where it has a desk', () => {
  assert.deepEqual(
    exampleItems([
      { ...example, name: 'one', title: 'One' },
      { ...example, name: 'two', title: 'Two', racks: 2, devices: 1 },
    ]).map(({ name, counts }) => [name, counts]),
    [
      ['one', '1 rack · 12 modules'],
      ['two', '2 racks · 1 device'],
    ],
  );
});

test('choosing an example again hands over a file of its own each time', async () => {
  const opened: File[] = [];
  const load = async (name: string) => ({
    name: `${name}.stellwerk`,
    mediaType: 'application/zip',
    content: new Blob([name]),
  });
  await addExample(load, 'night-shift', file => opened.push(file));
  await addExample(load, 'night-shift', file => opened.push(file));
  assert.equal(opened.length, 2);
  assert.notEqual(opened[0], opened[1]);
  assert.equal(opened[1]!.name, 'night-shift.stellwerk');
  assert.equal(await opened[1]!.text(), 'night-shift');
});
