import type { Project } from '../../generated/contracts.ts';
import type { SignalGraph } from './signalGraph.ts';

/** A tag as the signal world lists it. */
export type StreamTag = { id: string; label: string; color: string };

/** The tags that are on a cable which runs somewhere. */
export function streamTags({ patch: { paths } }: Project, { streams }: SignalGraph): StreamTag[] {
  return paths.flatMap(({ id, label, color, connectionIds }) =>
    streams.some(({ cableId }) => connectionIds.includes(cableId)) ? [{ id, label, color }] : [],
  );
}
