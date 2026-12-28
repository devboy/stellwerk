#!/usr/bin/env node
// One hash of everything in a commit that can show in a picture, by areas.mjs: the Pictures workflow takes none where
// it is the same before and after, and keeps those of `main` under it.
// Usage: node tools/ci/drawn.mjs <commit>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { checksOf } from './select.mjs';

const [commit] = process.argv.slice(2);
if (!commit) throw new Error('usage: drawn.mjs <commit>');

const drawn = execFileSync('git', ['ls-tree', '-r', '-z', commit], { encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\0')
  // Each entry is what the file holds, a tab and its path.
  .filter(entry => entry && checksOf(entry.slice(entry.indexOf('\t') + 1)).includes('pictures'));

console.log(createHash('sha256').update(drawn.join('\0')).digest('hex').slice(0, 40));
