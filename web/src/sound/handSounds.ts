import type { Hand } from '../workbench/api.ts';
import type { Sound } from './sounds.ts';

/**
 * What can be heard: what is in the hand, and what is plugged in and mounted. A rack has its own cables and the desk has
 * those that leave it or run between devices, each missing where there is no such thing.
 */
export type Audible = {
  hand: Hand;
  connections: unknown;
  deskCables: unknown;
  placements: unknown;
  /** The cable in the hand was pulled out of the desk, which the hand of the rack does not know of. */
  pulledOfDesk: boolean;
};

/** Whether the cable in the hand came out of the jacks it was in, rather than being a fresh one. */
const pulled = ({ hand, pulledOfDesk }: Audible) =>
  hand.kind === 'cable' && (pulledOfDesk || hand.cable.kind === 'replug');

/** The sound of getting from one moment to the next, if there is one. */
export function soundBetween(before: Audible, after: Audible): Sound | null {
  const was = before.hand,
    is = after.hand,
    patched = before.connections !== after.connections || before.deskCables !== after.deskCables,
    mounted = before.placements !== after.placements;
  if (is.kind === 'cable') {
    if (was.kind === 'cable') return patched ? 'plug' : null;
    return pulled(after) ? 'unplug' : 'take';
  }
  if (is.kind === 'modules') return was.kind !== 'modules' ? 'lift' : mounted ? 'place' : null;
  if (was.kind === 'cable') return patched || pulled(before) ? 'plug' : 'take';
  if (was.kind === 'modules') return mounted || !was.modules.added.length ? 'place' : null;
  return null;
}
