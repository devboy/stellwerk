import assert from 'node:assert/strict';
import test from 'node:test';
import { after, lessonNow, START, type Deed } from './lessons.ts';

const did = (...deeds: Deed[]) => deeds.reduce(after, START);
const now = (...deeds: Deed[]) => lessonNow(did(...deeds), false);

test('looking around comes first, then a cable, then a module, then the desk', () => {
  assert.equal(now(), 'look');
  assert.equal(now('looked'), 'cable');
  assert.equal(now('looked', 'took-cable'), 'module');
  assert.equal(now('looked', 'took-cable', 'added'), 'desk');
});

test('who takes a cable or adds a module straight away is not sent back', () => {
  assert.equal(now('took-cable'), 'module');
  assert.equal(now('added'), 'cable');
});

test('the first plug offers sound once, unless it is on, and going on answers it', () => {
  assert.equal(now('took-cable', 'plugged'), 'sound');
  assert.equal(lessonNow(did('took-cable', 'plugged'), true), 'module');
  assert.equal(now('took-cable', 'plugged', 'went-on'), 'module');
  assert.equal(now('took-cable', 'plugged', 'chose-sound'), 'module');
  assert.equal(now('took-cable', 'went-on', 'plugged'), 'sound', 'going on before any plug answers nothing');
  assert.equal(now('took-cable', 'plugged', 'went-on', 'plugged'), 'module');
});

test('once closed it stays closed, and nothing new keeps the progress as it is', () => {
  assert.equal(now('closed'), null);
  assert.equal(now('closed', 'looked', 'plugged'), null);
  const looked = did('looked');
  assert.equal(after(looked, 'looked'), looked);
  assert.equal(after(looked, 'went-on'), looked);
});

test('the flat view is told once how it zooms, whatever was learnt before, until it has been done', () => {
  const flat = (...deeds: Deed[]) => lessonNow(did(...deeds), false, false, true);
  assert.equal(flat('looked', 'took-cable', 'added', 'went-on'), 'zoom');
  assert.equal(flat('looked', 'took-cable', 'added', 'went-on', 'zoomed'), null);
  assert.equal(now('looked', 'took-cable', 'added', 'went-on'), null, 'in 3D there is nothing to tell');
  assert.equal(flat(), 'look', 'the first words of the flat view say it already');
  assert.equal(flat('zoomed'), 'cable');
});

test('an empty rack is only asked to get a module', () => {
  assert.equal(lessonNow(START, false, true), 'module');
  assert.equal(lessonNow(after(START, 'added'), false, true), null);
});

test('after the first module the desk is named once: opening something is enough to have seen it', () => {
  assert.equal(now('looked', 'took-cable', 'added'), 'desk');
  assert.equal(now('looked', 'took-cable', 'added', 'went-on'), null);
  assert.equal(now('looked', 'took-cable', 'went-on'), 'module', 'not before the first module');
});
