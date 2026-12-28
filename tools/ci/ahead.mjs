#!/usr/bin/env node
// Says whether this run's commit may be published: not where the page online is of a newer one. Writes `is` to
// $GITHUB_OUTPUT.
import { appendFileSync } from 'node:fs';
import { api, lastPublished } from './github.mjs';

const order = api(`compare/${lastPublished()}...${process.env.GITHUB_SHA}`, '.status');
const is = order === 'ahead' || order === 'identical';
console.log(`This commit is ${order} of the one online: ${is ? 'it is published' : 'the page stays as it is'}.`);
appendFileSync(process.env.GITHUB_OUTPUT, `is=${is}\n`);
