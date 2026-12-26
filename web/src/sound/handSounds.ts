import type { Hand } from '../workbench/api.ts';
import type { Sound } from './sounds.ts';

/** What can be heard: what is in the hand, and what is plugged in and mounted. */
export type Audible = { hand: Hand; connections: unknown; placements: unknown };

/** The sound of getting from one moment to the next, if there is one. */
export function soundBetween(before: Audible, after: Audible): Sound | null {
  const was = before.hand,
    is = after.hand,
    patched = before.connections !== after.connections,
    mounted = before.placements !== after.placements;
  if (is.kind === 'cable') {
    if (was.kind === 'cable') return patched ? 'plug' : null;
    return is.cable.kind === 'replug' ? 'unplug' : 'take';
  }
  if (is.kind === 'modules') return was.kind !== 'modules' ? 'lift' : mounted ? 'place' : null;
  if (was.kind === 'cable') return patched || was.cable.kind === 'replug' ? 'plug' : 'take';
  if (was.kind === 'modules') return mounted || !was.modules.added.length ? 'place' : null;
  return null;
}
