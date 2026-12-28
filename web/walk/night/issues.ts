import { titleOf, type Finding } from './findings.ts';

export type Issue = { title: string; body: string };

/** So many at once have one cause, most likely in the walk itself. */
const MOST = 10;

/** The issues to open for these findings: one for each that has none open yet. */
export function issuesFor(found: readonly Finding[], open: readonly string[], commit: string): Issue[] {
  const told = (detail: string) =>
    `Seen twice in a row by the nightly walk through the app, at ${commit}.\n\n${detail.slice(0, 3000).replace(/^/gm, '    ')}`;
  const issues =
    found.length > MOST
      ? [{ title: 'The nightly walk: most of it went wrong', body: told(found.map(titleOf).join('\n')) }]
      : found.map(finding => ({ title: titleOf(finding), body: told(finding.detail) }));
  const known = new Set(open);
  return issues.filter(({ title }) => !known.has(title) && known.add(title));
}
