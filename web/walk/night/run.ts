/**
 * Walks through a build of the app, each walk again where something went wrong, and writes down what went wrong twice:
 *
 *   node --experimental-strip-types web/walk/night/run.ts <site now> <site before> <out> [--firefox | --webkit] [walk…]
 *
 * The sites are builds for plain files at the root path that answer tests: `make site BASE=/ VITE_TEST_HOOKS=1`. `before`
 * is what was online earlier, for walks over an update. In `out`: night.md to read, findings.json, and what each walk kept.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openChrome, OTHERS, type Other } from '../../smoke/browser.ts';
import { serveFolder } from '../../smoke/staticSite.ts';
import { openVisitor, type Visitor } from '../visitor.ts';
import type { Site, Walk, Walker } from '../walk.ts';
import { WALKS } from '../walks/index.ts';
import { both, nightPage, type Finding } from './findings.ts';

/** A walk that takes longer hangs. */
const WALK_MS = 15 * 60_000;

const [now, before, out, ...rest] = process.argv.slice(2);
const named = rest.filter(word => word && !word.startsWith('--')),
  other = (Object.keys(OTHERS) as Other[]).find(name => rest.includes(`--${name}`));
/** Added to what a walk is about. */
const IN = { firefox: ' in Firefox', webkit: ' in Safari’s engine' },
  where = other ? IN[other] : '';
/** Playwright's own style for a screenshot, which the page's rules refuse. */
const REFUSED_STYLE = /Refused to apply a stylesheet/;
if (!now || !before || !out) throw new Error('usage: run.ts <site now> <site before> <out> [walk…]');
const sites: Record<Site, string> = { now: resolve(now), before: resolve(before) };

/** One try of a walk, in a browser of its own. */
async function attempt({ about: subject, walk }: Walk, folder: string): Promise<Finding[]> {
  await mkdir(folder, { recursive: true });
  const about = subject + where,
    found: Finding[] = [],
    visitors: Visitor[] = [];
  let served = sites.now;
  const site = await serveFolder(() => served, '/'),
    browser = await (other ? OTHERS[other].launch() : openChrome('chip'));
  const walker: Walker = {
    out: folder,
    folderOf: day => sites[day],
    serve: day => void (served = day in sites ? sites[day as Site] : day),
    async visit(visiting = {}) {
      const visitor = await openVisitor(browser, site.url, folder, visiting);
      visitors.push(visitor);
      return visitor;
    },
    check(holds, what, seen) {
      // The same thing may be looked at many times on a walk.
      if (!holds && !found.some(finding => finding.what === what))
        found.push({ about, what, detail: seen === undefined ? '' : JSON.stringify(seen, null, 1) });
    },
  };
  let late: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      walk(walker),
      new Promise((_, reject) => (late = setTimeout(() => reject(new Error('it takes too long')), WALK_MS))),
    ]);
  } catch (error) {
    found.push({ about, what: 'could not be walked to its end', detail: String((error as Error).stack ?? error) });
    await Promise.all(visitors.map((visitor, index) => visitor.keep(`where-it-stopped-${index + 1}`).catch(() => {})));
  } finally {
    clearTimeout(late);
  }
  const problems = visitors
    .flatMap(visitor => visitor.problems())
    .filter(problem => other !== 'webkit' || !REFUSED_STYLE.test(problem));
  if (problems.length) found.push({ about, what: 'errors in the console', detail: problems.join('\n') });
  await browser.close();
  await site.close();
  return found;
}

const chosen = Object.entries(WALKS).filter(([name]) => !named.length || named.includes(name));
const walked = [];
for (const [name, walk] of chosen) {
  const from = Date.now(),
    first = await attempt(walk, join(out, name)),
    found = first.length ? both(first, await attempt(walk, join(out, `${name}-again`))) : [];
  const seconds = (Date.now() - from) / 1000;
  walked.push({ about: walk.about + where, seconds, found, once: found.length ? [] : first });
  console.log(
    `${name.padEnd(16)} ${String(Math.round(seconds)).padStart(4)} s  ${found.length || first.length ? '' : 'good'}`,
  );
  for (const { what, detail } of first)
    console.log(
      `  ${found.some(finding => finding.what === what) ? 'FOUND' : 'once '} ${what}\n${detail.replace(/^/gm, '        ').slice(0, 1200)}`,
    );
}
await writeFile(join(out, 'night.md'), nightPage(walked));
await writeFile(
  join(out, 'findings.json'),
  JSON.stringify(
    walked.flatMap(({ found }) => found),
    null,
    1,
  ),
);
