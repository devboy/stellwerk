// The states of the desk the shots begin from.
import { PALETTE } from '../../../src/model/cableColor.ts';
import { FIRST_ALONE } from '../rack/desk.ts';
import type { DeskPlan } from '../rack/deskFile.ts';
import type { Built, System } from '../rack/system.ts';
import { FIRST_SYSTEM } from '../rack/systems.ts';

/** The first system alone on the desk, without a cable, as the building shots show it. */
export const buildDesk = (system: Partial<System> = {}): DeskPlan => ({
  racks: [{ id: 'first', system: { ...FIRST_SYSTEM, patch: [], ...system }, place: { x: 0, z: 0 } }],
});

const [upper, lower] = FIRST_SYSTEM.rows,
  [maths, kinks, batumi, ...rest] = lower!.filter(place => typeof place !== 'number');

/** The rack with Batumi standing at the far end of its row, away from its place beside Kinks. */
export const BEFORE_THE_MOVE = [upper!, [maths!, kinks!, ...rest, 4, batumi!]];

/** The first system with its modules in and no cable yet. */
export const UNPATCHED: DeskPlan = { racks: FIRST_ALONE.racks.map(rack => ({ ...rack, built: { tags: [] } })) };

/** The cable the tag shot tags and gives its voice's colour: wherever it is seen before that, it is green. */
export const UNTIL_TAGGED: Built = { colored: { 'ballista.out > mimeo.inL': PALETTE[0] } };

/** The finished first system as it stands before the tag is given. */
export const BEFORE_TAG: DeskPlan = { racks: FIRST_ALONE.racks.map(rack => ({ ...rack, built: UNTIL_TAGGED })) };
