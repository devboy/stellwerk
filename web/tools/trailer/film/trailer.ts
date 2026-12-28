// The trailer: the building passages from one near, steep view that does not move, each thing arriving whole on its
// beat, and every word painted on the desk or the wall of the room.
import manifest from '../../../package.json' with { type: 'json' };
import { framesOf } from '../beats.ts';
import type { Lettering } from '../room/lettering.ts';
import across from '../shots/across.ts';
import build from '../shots/build.ts';
import desk from '../shots/desk.ts';
import drop from '../shots/drop.ts';
import fill from '../shots/fill.ts';
import gear from '../shots/gear.ts';
import move from '../shots/move.ts';
import open from '../shots/open.ts';
import pick from '../shots/pick.ts';
import plug, { HOME, RESTS, SEAT } from '../shots/plug.ts';
import run from '../shots/run.ts';
import signal from '../shots/signal.ts';
import tag from '../shots/tag.ts';
import type { Film } from './model.ts';

/** One line lying on the desk before the rack, its paint laid on thick enough to be read on pale wood. */
const onDesk = (text: string, size: number, [x, z]: readonly [number, number], yaw = 0): readonly Lettering[] => [
  { on: 'desk', at: [x, z], yaw, text, size, gain: 2.6 },
];
/** Where the line lies before the rack in the steady view. */
const BEFORE_RACK = [-56, 380] as const;

/** What white paint looks like on the desk in the lamp's light. */
const CREAM = [218, 203, 174] as const;
/**
 * The drop's two lines on the wall as the camera's throw lands, beside the pictures and under them, in that cream and
 * lit so far that both come to it: the lamp falls more on one than on the other.
 */
const DROP_WORDS: readonly Lettering[] = (
  [
    ['Connect', [-108, -80]],
    ['your racks', [255, -465]],
  ] as const
).map(([text, at]) => ({ on: 'wall', at, text, size: 310, gain: 26, ink: CREAM, from: framesOf(0.6) }));

/**
 * Where the drum machine leaves the desk free through both shots that see it, narrowed so that the two lines stand tall.
 */
const GEAR_WORDS: readonly Lettering[] = ['Add your', 'other gear'].map((text, line) => ({
  on: 'desk',
  at: [108, 525 + 142 * line],
  yaw: -0.45,
  text,
  size: 122,
  stretch: 76,
  gain: 2.6,
}));

/**
 * The plug's take from the frame on which the room's light is back where it was before the plug was let go: the app lets
 * it drop as the cable's menu opens and lifts it again once that is shut.
 */
const LIT_AGAIN = 82.25;
/** The hand's carry and the cable's settling in slow motion, which the plug's shot ends on. */
const PLUG_BEATS = 8;

const HAND = { pointer: true };

export const TRAILER: Film = {
  shots: [
    { id: 'logo', beats: 2, logo: true },
    // In from the whole room and down to the rack over its first words: four beats of flight and two at rest.
    {
      id: 'open',
      beats: 6,
      take: open,
      words: onDesk('Build your rack', 62, [-35, 380], 0.08),
      excerpt: { from: 0 },
    },
    // Near on the app's sheet, so that the case being clicked can be read.
    {
      id: 'pick',
      beats: 2,
      take: pick,
      // Held: its last frame is of the desk that is starting, not yet all there.
      excerpt: { from: 0, punches: [{ from: 0, scale: 1.5, x: 0, y: 660 }], held: [55] },
      ...HAND,
    },
    {
      id: 'fill',
      beats: 9,
      take: fill,
      words: onDesk('Add your modules', 50, BEFORE_RACK),
      hero: { sound: 'place', gain: -5 },
    },
    {
      id: 'move',
      beats: 4,
      take: move,
      words: onDesk('Move them around', 50, BEFORE_RACK),
      // Held: while the hand comes to the module the app names what it passes over, and on the two frames after it is
      // set down it shows it named and seated before it has moved there.
      excerpt: { from: 0, held: [...Array.from({ length: 9 }, (_, frame) => 13 + frame), 57, 58] },
      ...HAND,
    },
    {
      id: 'plug',
      beats: PLUG_BEATS,
      take: plug,
      // The hand at its own pace to the button; a cut in time over the menu; then the plug goes home on the fourth beat
      // and the cable settles in slow motion until it rests.
      retime: [
        [0, 0],
        [SEAT, SEAT],
        [SEAT + 1, LIT_AGAIN],
        [framesOf(4), HOME],
        [framesOf(PLUG_BEATS), RESTS],
      ],
      hero: { sound: 'plug', gain: -1 },
      ...HAND,
    },
    {
      id: 'run',
      beats: 7,
      take: run,
      words: onDesk('Patch it', 62, [-56, 384]),
      // Held: the last cable brought back comes back chosen, its menu up until the key that lets it go.
      excerpt: { from: 0, held: [166, 167] },
    },
    {
      id: 'tag',
      beats: 4,
      take: tag,
      words: onDesk('Tag your cables', 52, [-35, 344]),
      // From the click on the cable. Held: the hand passes things the app names, once after that click.
      excerpt: { from: framesOf(2), held: [6, 7] },
      hero: { sound: 'tick', gain: 8 },
      ...HAND,
    },
    {
      id: 'signal',
      beats: 8,
      take: signal,
      // Gone as the diagram's names, which fly over the desk, reach it.
      words: onDesk('Follow the signal', 60, [-50, 362]).map(word => ({ ...word, until: framesOf(6) + 16 })),
      // Two beats of the room with its words, then the key. Held: at a key press the capture gets one black frame of the
      // app redrawing.
      excerpt: { from: framesOf(4), held: [56, 112, 140, 168, 196] },
    },
    // The last four of the close-ups: two beats, one, and two halves.
    { id: 'build', beats: 4, take: build, excerpt: { from: framesOf(6) } },
    { id: 'drop', beats: 4, take: drop, words: DROP_WORDS },
    // Cut on the action: a beat of the carry, the seat on the second beat, the audio return landing on the third.
    { id: 'across', beats: 3, take: across, excerpt: { from: framesOf(2) }, ...HAND },
    { id: 'gear', beats: 5, take: gear, words: GEAR_WORDS, excerpt: { from: 0 }, hero: { sound: 'plug' } },
    { id: 'desk', beats: 4, take: desk, words: GEAR_WORDS, excerpt: { from: 0 } },
    // The address, and between it and the name the app's own sentence on itself.
    { id: 'end', beats: 5, card: { address: 'devboy.github.io/stellwerk', line: manifest.description } },
  ],
  // Kick and bass, which come in 5.6 s into the track, land with the run of modules.
  music: { track: 'subfields', lands: { at: 5.6, on: 'fill', beat: 4 }, release: 3 },
  lowCut: { before: 'drop', beats: 2, hz: 220 },
  delivery: { width: 1280, height: 720 },
};
