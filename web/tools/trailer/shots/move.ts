import { framesOf } from '../beats.ts';
import type { Shot } from '../shot.ts';
import { BEFORE_THE_MOVE, buildDesk } from './desks.ts';
import { inRoom } from './room.ts';
import { STEADY } from './views.ts';

const TAKEN = framesOf(0.75),
  SET_DOWN = framesOf(2);
/** The bare desk right of the rack, where the app names nothing. */
const AWAY = { x: 0.965, y: 0.45 };

/** In the room, one module is picked up and set down beside Kinks; its neighbours make room. */
export default {
  name: 'move',
  seed: 0x3021ea29,
  frames: framesOf(4),
  desk: buildDesk({ rows: BEFORE_THE_MOVE }),
  camera: [{ at: 0, ...STEADY }],
  gestures: [
    { does: 'jump', at: 0, to: AWAY },
    // Among its sliders, where no jack is under the pointer, and taken at once, before the app names anything.
    { does: 'reach', arrive: TAKEN - 2, to: { module: 'batumi', beside: [0, -28] }, width: 120 },
    { does: 'click', at: TAKEN - 1, held: 1 },
    { does: 'key', at: TAKEN, key: 'g', means: 'take' },
    { does: 'reach', arrive: SET_DOWN - 4, to: { module: 'kinks', beside: [70, 40] }, width: 120 },
    { does: 'click', at: SET_DOWN, means: 'place', held: 4 },
    // Set down, it stays chosen: Escape lets it go.
    { does: 'key', at: SET_DOWN + 2, key: 'Escape', unheard: true },
    // Gone once it has set the module down: any way off the rack leads over things the app would name.
    { does: 'leave', at: SET_DOWN + 1 },
    { does: 'jump', at: SET_DOWN + 1, to: { x: 0.98, y: 0.97 } },
  ],
  extras: inRoom('desk'),
} satisfies Shot;
