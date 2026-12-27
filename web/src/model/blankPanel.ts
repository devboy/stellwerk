/** What is said about a plain panel, which stands for a module the library doesn't have. */
import type { Definition } from '../generated/contracts.ts';

/** A plain panel of an import has no jacks. One that stands in for a module of one's own keeps those with cables. */
export const takesNoPlug = ({ standIn, ports }: Definition): boolean => !!standIn && !ports.length;

export const plugRefusal = (name: string) => `${name} is not in the library yet, so it has no jacks to plug into.`;

/** How many jacks of a module are free, in words. */
export const jackWords = (definition: Definition, free: number): string =>
  takesNoPlug(definition) ? 'No jacks yet' : `${free} free ${free === 1 ? 'jack' : 'jacks'}`;
