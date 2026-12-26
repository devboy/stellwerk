import type { Endpoint, Project } from '../generated/contracts.ts';
import { equalEndpoints } from '../model/projectIndex.ts';
import { type CablesShown } from './scene.ts';

/** What the pointer rests on, as far as cables are concerned. */
export type PointedAt = { cableId: string } | { jack: Endpoint } | { instanceId: string } | null;

/** How long the pointer has to rest on something until its cables come forward. Crossing the rack must not make it flicker. */
export const REST_MS = 170;

export type CableEmphasis = {
  /** The cables that stand out while the others are faded; null while none are faded. */
  lit: ReadonlySet<string> | null;
  /** The only cables that are drawn at all; null for all of them. */
  shown: ReadonlySet<string> | null;
};

export function cablesAt(project: Project, pointed: PointedAt): ReadonlySet<string> | null {
  if (!pointed) return null;
  if ('cableId' in pointed) return new Set([pointed.cableId]);
  const touches =
    'jack' in pointed
      ? (end: Endpoint) => equalEndpoints(end, pointed.jack)
      : (end: Endpoint) => end.instanceId === pointed.instanceId;
  const ids = project.patch.connections.filter(({ from, to }) => touches(from) || touches(to)).map(({ id }) => id);
  return ids.length ? new Set(ids) : null;
}

/** Where not all cables are drawn, those of the selection stay; without one, pointing at something shows its cables. */
export function emphasise(
  project: Project,
  selected: ReadonlySet<string> | null,
  pointed: PointedAt,
  shown: CablesShown,
): CableEmphasis {
  // Pointing at something dims nothing.
  const lit = selected ?? (shown === 'all' ? null : cablesAt(project, pointed));
  return {
    lit: shown === 'all' ? lit : null,
    shown: shown === 'all' ? null : shown === 'none' ? new Set() : (lit ?? new Set()),
  };
}
