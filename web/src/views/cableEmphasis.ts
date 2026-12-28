import type { Endpoint } from '../generated/contracts.ts';
import type { Patched } from '../model/patched.ts';
import { LIGHT } from '../design/scene.ts';
import { equalEndpoints } from '../model/projectIndex.ts';
import { patchOf, type SceneProps } from './scene.ts';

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

export function cablesAt(project: Patched, pointed: PointedAt): ReadonlySet<string> | null {
  if (!pointed) return null;
  if ('cableId' in pointed) return new Set([pointed.cableId]);
  const touches =
    'jack' in pointed
      ? (end: Endpoint) => equalEndpoints(end, pointed.jack)
      : (end: Endpoint) => end.instanceId === pointed.instanceId;
  const ids = project.patch.connections.filter(({ from, to }) => touches(from) || touches(to)).map(({ id }) => id);
  return ids.length ? new Set(ids) : null;
}

type Looked = Pick<SceneProps, 'rack' | 'highlightedCables' | 'lit' | 'presentation' | 'cableInHand' | 'desk'>;

/**
 * Which cables stand out and which are drawn at all, the same in 2D and 3D. `pointed` is what the pointer rests on while
 * the hand is empty. Where not all cables are drawn, those of the selection stay; without one, pointing shows its cables.
 */
export function emphasise(
  { rack, highlightedCables, lit: asked, presentation, cableInHand, desk }: Looked,
  pointed: PointedAt,
): CableEmphasis {
  const project = patchOf({ rack }),
    marks = rack?.marks ?? [];
  const shown = presentation.cables;
  if (shown !== 'all') {
    const lit = highlightedCables ?? cablesAt(project, pointed);
    return { lit: null, shown: shown === 'none' ? new Set() : (lit ?? new Set()) };
  }
  let lit = highlightedCables;
  // While something else is shown and the rack sinks into dusk, cables that have nothing to do with it step back too.
  if (!lit && !cableInHand && asked && LIGHT[asked.look].rack < 1)
    lit = new Set(marks.flatMap(mark => ('cableId' in mark ? [mark.cableId] : [])));
  // A chosen cable between things on a desk stands out among all, as one of the rack does.
  if (desk?.selectedCable) lit = new Set([...(lit ?? []), desk.selectedCable]);
  // Pointing at something dims nothing; a cable that has stepped back comes forward.
  if (lit && pointed && 'cableId' in pointed) lit = new Set([...lit, pointed.cableId]);
  return { lit, shown: null };
}
