#!/usr/bin/env node
// Says of a pull request, as it is now, that somebody has looked: at what it changes, or at pictures that differ. A later
// commit asks for it again.
// Usage: node tools/release/approve.mjs <number> review|pictures "<what was seen>"
import { SAID } from './readiness.mjs';
import { gh, pullRequest } from './tools.mjs';

const [number, what, seen] = process.argv.slice(2);
if (!SAID[what] || !seen) throw new Error('usage: approve.mjs <number> review|pictures "<what was seen>"');
const { headRefOid } = pullRequest(number);
gh(
  ...['api', `repos/{owner}/{repo}/statuses/${headRefOid}`],
  ...['-f', 'state=success', '-f', `context=${SAID[what]}`, '-f', `description=${seen.slice(0, 140)}`],
);
console.log(`#${number} ${headRefOid.slice(0, 8)}: ${SAID[what]}`);
