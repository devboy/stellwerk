/** The shipped gear as this page has it: loaded once, and only when a desk or the choice for it wants it. */
import type { Gear } from '../generated/contracts.ts';
import type { Held } from './store/held.ts';
import { pageGearShelf } from './store/pageGearShelf.ts';
import { useKept } from './store/useKept.ts';

const NONE: readonly Gear[] = [];
const all = ({ value }: Held<readonly Gear[]>) => value ?? NONE;

/** The shipped gear, waited for as long as it takes. */
export const loadGear = pageGearShelf.wait;

/** The shipped gear, or why it could not be had. */
export const askGear = pageGearShelf.ask;

export const useGear = (wanted: boolean): readonly Gear[] => useKept(pageGearShelf, all, wanted);
