import type { Project } from '../../generated/contracts.ts';
import { readSignals, type SignalGraph } from './signalGraph.ts';
import { KINDS, type SignalKind } from './signalKinds.ts';

/** The kinds of the legend that are in a patch, in the order of their descriptions. */
export function legendKinds({ streams }: SignalGraph): SignalKind[] {
  const present = new Set(streams.map(({ kind }) => KINDS[kind].group));
  return (Object.keys(KINDS) as SignalKind[]).filter(kind => present.has(kind));
}

/** The cables that belong to an entry of the legend. */
export const cablesOfKind = ({ streams }: SignalGraph, group: SignalKind): ReadonlySet<string> =>
  new Set(streams.filter(({ kind }) => KINDS[kind].group === group).map(({ cableId }) => cableId));

/** Names the kind of any cable of a patch. */
export function cableKindNames(project: Project): (cableId: string) => string | undefined {
  const names = new Map(readSignals(project).streams.map(({ cableId, kind }) => [cableId, KINDS[kind].name]));
  return cableId => names.get(cableId);
}
