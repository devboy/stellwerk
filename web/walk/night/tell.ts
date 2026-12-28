/**
 * Opens an issue for each finding of a night that has none yet, by the account `gh` is given:
 *
 *   node --experimental-strip-types web/walk/night/tell.ts <findings.json> <commit>
 */
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import type { Finding } from './findings.ts';
import { issuesFor } from './issues.ts';

const LABEL = 'nightly';
const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8' }).trim();

const [file, commit] = process.argv.slice(2);
if (!file || !commit) throw new Error('usage: tell.ts <findings.json> <commit>');
const found = JSON.parse(await readFile(file, 'utf8')) as Finding[];
const open = JSON.parse(
  gh('issue', 'list', '--label', LABEL, '--state', 'open', '--limit', '500', '--json', 'title'),
) as { title: string }[];
for (const { title, body } of issuesFor(
  found,
  open.map(issue => issue.title),
  commit,
))
  console.log(gh('issue', 'create', '--label', LABEL, '--title', title, '--body', body));
