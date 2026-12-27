import type { Thing } from '../../generated/contracts.ts';
import { counted } from '../counted.ts';

/** How a sentence about the desk calls a thing on it: a rack by its name, everything else with the article. */
export const aThing = (name: string, { rack }: Pick<Thing, 'rack' | 'gear'> = {}): string =>
  rack ? name : `the ${name}`;

/** A thing as a sentence calls it, with the cables that go where it goes. */
export const withItsCables = (thing: string, cables: number): string =>
  cables ? `${thing} and its ${cables === 1 ? 'cable' : counted(cables, 'cable')}` : thing;
