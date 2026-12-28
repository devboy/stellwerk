import type { DeskPlan } from './deskFile.ts';
import { TAG_COLOR } from './system.ts';
import { FIRST_SYSTEM, SECOND_SYSTEM } from './systems.ts';

const FIRST = { id: 'rack', system: FIRST_SYSTEM, place: { x: 0, z: 0 } };

export const FIRST_ALONE: DeskPlan = { racks: [FIRST] };

export const FULL_DESK: DeskPlan = {
  racks: [FIRST, { id: 'second', system: SECOND_SYSTEM, place: { x: 22, z: 8 } }],
  gear: [{ id: 'tr-1000', model: 'roland/tr-1000', place: { x: 24, z: 24 } }],
  cables: [
    { from: 'rack/pam.out4', to: 'second/metropolix.clockIn', color: TAG_COLOR.clock },
    { from: 'rack/pam.out5', to: 'tr-1000.triggerIn', color: TAG_COLOR.clock },
    { from: 'second/morphagene.outL', to: 'rack/vca.in2', color: TAG_COLOR.sequence },
  ],
};
