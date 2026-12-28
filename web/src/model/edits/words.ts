/** Why an edit is refused, where the words are used in more than one place. */
import type { Refusal, Why } from './list.ts';

export const refuse = (refused: string, why: Why = 'rule'): Refusal => ({ refused, why });

export const NO_ROOM_ON_DESK = 'There is no room left on the desk';

export const noRack = () => refuse('There is no rack on this desk');

export const lockedWords = (names: readonly string[]) =>
  `${names.length === 1 ? `${names[0]} is` : `${names.length} modules are`} locked. Unlock to change.`;

// What is gone already leaves nothing to change, so a click that comes after it says nothing.
export const noModule = (id: string) => refuse(`There is no module "${id}" on this desk`, 'unchanged');
export const noThing = (id: string) => refuse(`There is no thing "${id}" on this desk`, 'unchanged');
export const noCable = (id: string) => refuse(`There is no cable "${id}" on this desk`, 'unchanged');
export const noGear = (id: string) => refuse(`There is no gear "${id}".`);
