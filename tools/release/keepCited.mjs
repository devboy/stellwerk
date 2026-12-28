#!/usr/bin/env node
// Of a folder with what somebody saw while looking at a build, keeps what they wrote (.md) and the files it names, and
// removes everything else in it.
// Usage: node tools/release/keepCited.mjs [--dry] <folder>
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';

const dry = process.argv.includes('--dry'),
  [folder] = process.argv.slice(2).filter(word => word !== '--dry');
if (!folder) throw new Error('usage: keepCited.mjs [--dry] <folder>');

const files = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory())
  .map(entry => join(entry.parentPath, entry.name));
const written = files.filter(file => file.endsWith('.md'));
if (!written.length) throw new Error(`nothing is written down in ${folder}, so nothing is removed`);
const words = written.map(file => readFileSync(file, 'utf8')).join('\n');

const uncited = files.filter(file => !written.includes(file) && !words.includes(basename(file)));
if (!dry) for (const file of uncited) rmSync(file);
console.log(`${dry ? 'would remove' : 'removed'} ${uncited.length} of ${files.length} files in ${folder}`);
