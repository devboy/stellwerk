import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { sourceURLIsSafe } from './libraryDraft.ts';
import { sameBuild } from '../planning/model/build.ts';
import { validateControlValue } from './controlValueValidation.ts';

// The cases the Go tests run too, so that the app never asks for something the rules then refuse.
const cases = (path: string) => JSON.parse(readFileSync(new URL(`../../../internal/${path}`, import.meta.url), 'utf8'));
const rules = cases('project/testdata/rules.json'),
  builds = cases('planning/testdata/builds.json');

test('addresses are judged as the server judges them', () => {
  for (const { url, safe } of rules.urls) assert.equal(sourceURLIsSafe(url), safe, JSON.stringify(url));
});

test('control values are judged as the server judges them', () => {
  for (const { control, value, valid } of rules.values)
    assert.equal(validateControlValue(control, value) === null, valid, JSON.stringify([control, value]));
});

test('a rebuild is told apart as the server tells it', () => {
  for (const change of builds.changes)
    assert.equal(sameBuild(builds.project, { ...builds.project, ...change.replaces }), change.sameBuild, change.name);
});
