import type { Action, Feature } from './api.ts';

/** What a sheet does not take away: the way back, and taking the last step back, as the notice beside it offers. */
const ALWAYS = new Set(['back', 'undo', 'redo']);

/**
 * All actions there are, in the order in which they take keys, each possible only where it belongs: the ones of a sheet
 * while it is open, all others while none is. A feature that has the picture to itself is alone with its actions.
 */
export function gather(core: readonly Action[], features: readonly Feature[], sheet: string | null): Action[] {
  const alone = features.find(({ exclusive }) => exclusive),
    all = alone ? alone.actions : [...core, ...features.flatMap(({ actions }) => actions)];
  return all.map(action => {
    if (alone || ALWAYS.has(action.id)) return action;
    const here = action.during ? action.during === sheet : sheet === null;
    return { ...action, when: () => here && (!action.when || action.when()) };
  });
}
