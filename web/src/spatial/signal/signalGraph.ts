import type { Endpoint, Port } from '../../generated/contracts.ts';
import type { Patched } from '../../model/patched.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { isMidi } from '../../model/cableWords.ts';
import { isPin } from '../../model/leads.ts';
import { isWholeThing } from '../../model/desk/wiring.ts';
import { KINDS, type SignalKind } from './signalKinds.ts';

/** One cable, read in the direction its signal takes. */
export type Stream = {
  cableId: string;
  source: Endpoint;
  destination: Endpoint;
  /** Whether the signal runs against the order in which the cable was saved. */
  reversed: boolean;
  /** False where neither jack says which way the signal goes; the order of the cable decides then. */
  certain: boolean;
  kind: SignalKind;
  /** Both its ends are on one device. */
  withinDevice: boolean;
};

/** Which module feeds which. */
export type SignalGraph = { streams: readonly Stream[]; moduleIds: readonly string[] };

/** The modules these cables run between, or null if all cables are meant. */
export const reachedBy = ({ streams }: SignalGraph, cables: ReadonlySet<string> | null): ReadonlySet<string> | null =>
  cables &&
  new Set(
    streams
      .filter(({ cableId }) => cables.has(cableId))
      .flatMap(({ source, destination }) => [source.instanceId, destination.instanceId]),
  );

const SOURCE = 2,
  EITHER = 1,
  SINK = 0;
const leaning = (port: Port | undefined) =>
  port?.direction === 'out' ? SOURCE : port?.direction === 'in' ? SINK : EITHER;

const WORDS: readonly (readonly [word: RegExp, kind: SignalKind])[] = [
  [/midi/, 'midi'],
  [/clock/, 'clock'],
  [/trig/, 'trigger'],
  [/gate/, 'gate'],
  [/audio|noise/, 'audio'],
  [/cv/, 'control'],
];
/** The kinds a jack names, "gate/trigger" for one, in its order. One that names more than two takes anything and says nothing. */
function namedBy({ signal }: Port): SignalKind[] {
  const named = (signal?.toLowerCase().split('/') ?? []).flatMap(
    part => WORDS.find(([word]) => word.test(part))?.[1] ?? [],
  );
  return named.length > 2 ? [] : named;
}
/** Jacks often take more than they are sent, so the narrower of two answers is the better one. */
const TELLING: Record<SignalKind, number> = {
  midi: 6,
  clock: 5,
  trigger: 4,
  gate: 3,
  control: 2,
  audio: 1,
  unknown: 0,
};
const moreTelling = (a: SignalKind, b: SignalKind) => (TELLING[b] > TELLING[a] ? b : a);

export function readSignals(project: Patched): SignalGraph {
  const { instances, definitionOf } = indexProject(project);
  const portAt = ({ instanceId, portId }: Endpoint) => definitionOf(instanceId)?.ports.find(({ id }) => id === portId);
  const streams = project.patch.connections.flatMap((cable): Stream[] => {
    const from = portAt(cable.from),
      to = portAt(cable.to);
    if (!from || !to) return [];
    const reversed = leaning(from) < leaning(to);
    const at = definitionOf(cable.from.instanceId);
    return [
      {
        cableId: cable.id,
        withinDevice: cable.from.instanceId === cable.to.instanceId && !!at && isWholeThing(at),
        source: reversed ? cable.to : cable.from,
        destination: reversed ? cable.from : cable.to,
        reversed,
        certain: leaning(from) !== leaning(to),
        kind: reversed ? cableKind(to, from) : cableKind(from, to),
      },
    ];
  });
  spreadThroughMultiples(streams, portAt);
  const moduleIds: string[] = [];
  for (const { source, destination } of streams)
    for (const { instanceId } of [source, destination]) if (!moduleIds.includes(instanceId)) moduleIds.push(instanceId);
  return { streams, moduleIds };
}

function cableKind(source: Port, destination: Port): SignalKind {
  // A jack that sends MIDI sends nothing else worth telling; a USB socket that says nothing more takes its word.
  if (isMidi(source) || (isMidi(destination) && source.signal === 'USB')) return 'midi';
  const sent = namedBy(source),
    taken = namedBy(destination),
    both = sent.find(kind => taken.includes(kind));
  if (both) return both;
  const from = sent[0] ?? 'unknown',
    to = taken[0] ?? 'unknown';
  // An audio output into a control input is audio-rate modulation, and an output knows whether it sends gates or triggers.
  if ((from === 'audio' && to === 'control') || (from !== 'unknown' && KINDS[from].group === KINDS[to].group))
    return from;
  return moreTelling(from, to);
}

/**
 * A multiple copies what is fed into it. Where what feeds it is unknown, or audio, which is also what switches and
 * signal gates say for whatever passes through them, the cables on it carry the most telling kind among them.
 */
function spreadThroughMultiples(streams: Stream[], portAt: (endpoint: Endpoint) => Port | undefined) {
  const groups = new Map<string, Stream[]>();
  for (const stream of streams)
    for (const jack of [stream.source, stream.destination]) {
      // Pins without a direction are not one multiple: each is a node of its own.
      if (portAt(jack)?.direction !== 'both' || isPin(portAt(jack))) continue;
      // Multiples with several groups number them in the names of their jacks.
      const key = `${jack.instanceId}:${/\d+/.exec(portAt(jack)!.label)?.[0] ?? ''}`,
        group = groups.get(key);
      if (group) group.push(stream);
      else groups.set(key, [stream]);
    }
  for (const group of groups.values()) {
    const fed = group.find(({ source }) => portAt(source)?.direction !== 'both')?.kind;
    const kind =
      fed && fed !== 'audio' && fed !== 'unknown'
        ? fed
        : group.reduce<SignalKind>((best, stream) => moreTelling(best, stream.kind), 'unknown');
    for (const stream of group) stream.kind = kind;
  }
}
