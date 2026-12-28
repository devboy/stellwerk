/** What a night has found, and how it is told. */

export type Finding = {
  /** Where: what people do there. */
  about: string;
  /** What did not hold, in the same words every night. */
  what: string;
  /** As it was seen this time. */
  detail: string;
};

export const titleOf = ({ about, what }: Finding) => `${about}: ${what}`.slice(0, 200);

/** Only what goes wrong twice in a row is told: a slow moment is no fault. */
export const both = (first: readonly Finding[], second: readonly Finding[]) =>
  first.filter(finding => second.some(other => titleOf(other) === titleOf(finding)));

const indented = (text: string) => text.replace(/^/gm, '    ');

/** The page of the night, in Markdown. `once` went wrong at the first try only. */
export function nightPage(
  walked: readonly { about: string; seconds: number; found: readonly Finding[]; once: readonly Finding[] }[],
): string {
  const told = walked.flatMap(({ found }) => found);
  return [
    told.length ? `## ${told.length} found` : '## Nothing found',
    ...told.map(finding => `- **${titleOf(finding)}**\n\n${indented(indented(finding.detail || 'nothing more'))}\n`),
    '| Walk | Seconds | |',
    '|---|---|---|',
    ...walked.map(({ about, seconds, found, once }) => {
      const how = found.length
        ? `${found.length} found`
        : once.length
          ? `good at the second try; first: ${once.map(({ what }) => what).join('; ')}`
          : 'good';
      return `| ${about} | ${Math.round(seconds)} | ${how.replaceAll('|', '/')} |`;
    }),
    '',
  ].join('\n');
}
