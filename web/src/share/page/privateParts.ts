import type { Project } from '../../generated/contracts.ts';

/**
 * What must not turn up in any file of a page. The server searches the finished files for it. It knows the live rack by
 * itself, but the page may show another version, whose notes only the app has at hand.
 */
export function privateParts(
  { definitions, instances, patch, case: { sourceNotes } }: Project,
  withNotes: boolean,
): string[] {
  const parts = [
    ...instances.flatMap(({ id, notes }) => [id, notes]),
    ...sourceNotes,
    ...definitions.flatMap(({ sources, panelAsset }) => [
      ...sources.map(({ url }) => url),
      panelAsset?.path,
      panelAsset?.source.url,
    ]),
    ...patch.connections.map(({ id }) => id),
    ...(withNotes ? [] : [...patch.connections, ...patch.paths].map(({ annotation }) => annotation)),
  ];
  return [...new Set(parts.flatMap(part => part?.trim() || []))];
}
