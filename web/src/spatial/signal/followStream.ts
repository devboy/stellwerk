import type { SignalGraph, Stream } from './signalGraph.ts';

export type Step = 'onwards' | 'back' | 'next beside' | 'previous beside';

/**
 * Where following the signal leads from one cable. Onwards and back walk through all of them: along the signal as far as
 * it goes, then on from the last module where it branched, and at last to the next source. Beside are the other cables
 * of the same module. Without a cable it starts at the first source.
 */
export function followStream(
  { streams }: SignalGraph,
  cableId: string | null,
  step: Step,
  among: ReadonlySet<string> | null,
): string | null {
  const way = walk(streams.filter(stream => !among || among.has(stream.cableId))),
    at = way.findIndex(stream => stream.cableId === cableId);
  if (at < 0) return way[0]?.cableId ?? null;
  if (step === 'onwards' || step === 'back')
    return way[Math.max(0, Math.min(way.length - 1, at + (step === 'onwards' ? 1 : -1)))]!.cableId;
  const beside = way.filter(({ source }) => source.instanceId === way[at]!.source.instanceId),
    index = beside.indexOf(way[at]!) + (step === 'next beside' ? 1 : -1);
  return beside[(index + beside.length) % beside.length]!.cableId;
}

/** Every cable once, in the order a signal would show them. */
function walk(streams: readonly Stream[]): Stream[] {
  const way = new Set<Stream>(),
    fed = new Set(streams.filter(stream => !isLoop(stream)).map(({ destination }) => destination.instanceId));
  const follow = (stream: Stream) => {
    if (way.has(stream)) return;
    way.add(stream);
    const onwards = streams.filter(({ source }) => source.instanceId === stream.destination.instanceId);
    for (const next of [...onwards.filter(({ kind }) => kind === stream.kind), ...onwards]) follow(next);
  };
  for (const stream of streams) if (!fed.has(stream.source.instanceId)) follow(stream);
  // What only goes round in circles has no source to start from.
  streams.forEach(follow);
  return [...way];
}

const isLoop = ({ source, destination }: Stream) => source.instanceId === destination.instanceId;
