import assert from 'node:assert/strict';
import { test } from 'node:test';
import { panelImageProblem, SOURCE_PROBLEM, type PictureState } from './panelImageProblem.ts';

const SAVED: PictureState = {
  waiting: false,
  picture: true,
  source: { url: '', label: '' },
  fitting: false,
  fits: false,
  anchorsFit: true,
  applied: false,
};

test('a saved or missing picture, fitted or not, keeps nothing from being saved', () => {
  assert.equal(panelImageProblem(SAVED), null);
  assert.equal(panelImageProblem({ ...SAVED, picture: false, source: null, fitting: true }), null);
  assert.equal(panelImageProblem({ ...SAVED, fitting: true, fits: true, applied: true }), null);
});

test('a picked file, a bad source and a fitting that was not applied keep it from being saved', () => {
  assert.match(panelImageProblem({ ...SAVED, waiting: true })!, /cancel it/);
  assert.equal(panelImageProblem({ ...SAVED, source: { url: 'javascript:alert(1)', label: '' } }), SOURCE_PROBLEM);
  assert.match(panelImageProblem({ ...SAVED, fitting: true })!, /Correct how/);
  assert.match(panelImageProblem({ ...SAVED, fitting: true, fits: true, anchorsFit: false })!, /outside/);
  assert.match(panelImageProblem({ ...SAVED, fitting: true, fits: true })!, /Use this picture/);
});
