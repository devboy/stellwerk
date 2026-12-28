/** The one shelf of gear of this page, over its backend. */
import { backend } from '../../backend/index.ts';
import { createGearShelf } from './gearShelf.ts';

export const pageGearShelf = createGearShelf({ loadGear: () => backend().loadGear() });
