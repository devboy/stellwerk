import type { Thing } from '../../generated/contracts.ts';

/** How a sentence about the desk calls a thing on it: a rack by its name, everything else with the article. */
export const aThing = (name: string, { rack }: Pick<Thing, 'rack' | 'gear'> = {}): string =>
  rack ? name : `the ${name}`;
