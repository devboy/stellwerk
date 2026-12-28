import { colorKey, PALETTE } from '../../../src/model/cableColor.ts';
import { framesOf } from '../beats.ts';
import { FIRST_ALONE } from '../rack/desk.ts';
import { rackOf } from '../rack/system.ts';
import { FIRST_SYSTEM } from '../rack/systems.ts';
import type { Gesture, JackName, Shot } from '../shot.ts';
import { UNTIL_TAGGED } from './desks.ts';
import { inRoom } from './room.ts';
import { STEADY } from './views.ts';

/** From one cable to the next: half a beat. */
const EVERY = 14;
/** The patching and the taking back happen before the first frame, from this far before. */
const LEAD = 240,
  PATCH_EVERY = 12,
  UNDO_EVERY = 3;

/**
 * The input each coming cable goes into, in landing order. Every one lands well away from the one before, and a cable's
 * place in the order is one of the app's five ways of hanging it: this order has none resting in a sharp zigzag.
 */
const LANDING_ORDER: readonly JackName[] = [
  'ballista.gate',
  'outs.inR',
  'vhikk.fuseCv',
  'outs.inL',
  'vca.in1',
  'maths.ch1Trig',
  'mimeo.inL',
  'vca.cv4',
  'ballista.v-oct',
  'beads.inL',
  'ripples.in1',
  'ballista.harmonics-cv',
  'vca.in4',
];

/** Cables whose output lies under one already in, where an empty hand takes that cable: started at their input. */
const FROM_THE_INPUT: readonly JackName[] = ['maths.ch1Trig'];

/** All cables of the rack but the one that is in already, in the order they land. */
function comingCables() {
  const cables = rackOf(FIRST_SYSTEM, UNTIL_TAGGED).project.patch.connections.map(({ from, to, color }) => ({
    from: `${from.instanceId}.${from.portId}` as JackName,
    to: `${to.instanceId}.${to.portId}` as JackName,
    color: color!,
  }));
  const coming = LANDING_ORDER.map(input => cables.find(({ to }) => to === input)!);
  if (coming.length !== cables.length - 1) throw new Error('the landing order does not name every coming cable');
  return coming;
}

const coming = comingCables();

const patched = coming.flatMap(({ from, to, color }, index): Gesture[] => {
  const release = -LEAD + 10 + index * PATCH_EVERY,
    [start, end] = FROM_THE_INPUT.includes(to) ? [to, from] : [from, to];
  // The app hears where the pointer is a frame before it hears a key.
  return [
    { does: 'jump', at: release - 7, to: { jack: start } },
    { does: 'key', at: release - 5, key: 'c' },
    { does: 'key', at: release - 5, key: colorKey(PALETTE.indexOf(color)) },
    { does: 'jump', at: release - 4, to: { jack: end } },
    { does: 'click', at: release, held: 2 },
  ];
});
/** The frame the last cable is in and the taking back can begin. */
const unpatched = -LEAD + 10 + coming.length * PATCH_EVERY;
const takenBack = coming.map((_, index): Gesture => ({
  does: 'key',
  at: unpatched + index * UNDO_EVERY,
  key: 'Meta+z',
}));
const broughtIn = coming.map(({ to }, index): Gesture => {
  const home = index * EVERY;
  return {
    does: 'key',
    at: home - 2,
    key: 'Shift+Meta+z',
    means: 'plug',
    unheard: true,
    lands: { at: home, on: { jack: to } },
  };
});
/** The last cable plugged is still the chosen one, so it comes back chosen: its menu opens and all others step back. */
const letGo: Gesture = { does: 'key', at: (coming.length - 1) * EVERY - 1, key: 'Escape', unheard: true };

/**
 * An honest time-lapse with the app's own history: every cable is really taken and plugged, all are taken back again,
 * unseen; in the shot Redo brings them in one after the other, each there at once and at rest, in the steady view.
 */
export default {
  name: 'run',
  frames: framesOf(7),
  lead: LEAD,
  desk: { racks: FIRST_ALONE.racks.map(rack => ({ ...rack, built: { ...UNTIL_TAGGED, tags: ['clock'] } })) },
  pointer: false,
  // Without the app's animations nothing flies or swings in.
  settings: { animations: false },
  camera: [
    // Unseen, from high above, where no jack is in front of another or behind a cable while the cables go in.
    { at: -9, look: [5, 71, 150], yaw: 0, pitch: 1.5, seen: 300 },
    { at: -0.5, look: [5, 71, 150], yaw: 0, pitch: 1.5, seen: 300 },
    { at: 0, ...STEADY },
  ],
  // The pointer goes off to the corner, or what it rests on would stand out and the rest step back.
  gestures: [...patched, { does: 'jump', at: unpatched, to: { x: 0.02, y: 0.02 } }, ...takenBack, ...broughtIn, letGo],
  cables: coming.length + 1,
  patched: [['pam.out1', 'marbles.tClock'], ...coming.map(({ from, to }) => [from, to] as const)],
  extras: inRoom('desk'),
} satisfies Shot;
