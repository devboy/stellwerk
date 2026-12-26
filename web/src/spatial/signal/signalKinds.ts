/**
 * The kinds of signal and how each of them moves. A kind is described here once; the light in the scene, the legend, the
 * jacks it arrives at and the tests all read the same description.
 */
import * as THREE from 'three';
export type SignalKind = 'audio' | 'control' | 'gate' | 'trigger' | 'clock' | 'midi' | 'unknown';

/** The light at one place of the pattern. Only the light moves; the cable keeps its shape. */
export type Shade = {
  /** Brightness, 0 to 1. */
  light: number;
  /** Where the line of light sits across the cable, -1 to 1, 0 for the middle. */
  sway: number;
};

export type KindDescription = {
  name: string;
  /** The entry of the legend it belongs to. */
  group: SignalKind;
  /** Millimetres travelled in a second, and after which length the pattern repeats. */
  speedMm: number;
  periodMm: number;
  /** How wide the line of light is across the cable, in millimetres. */
  lineMm: number;
  /** How much of that light the rest of the jacket shows beside the line: 0 for none, 1 for all of it evenly lit. */
  around: number;
  /** The pattern at `d` millimetres, from 0 to the period. What is further along arrives first. */
  shade(d: number): Shade;
  /** How brightly the jack shows it while the pattern stands at `d` there, 0 to 1. */
  arrival(d: number): number;
};

/** Light in the colour of a cable as dark as this or darker would not be seen in the signal world. */
const DIMMEST_LIGHTNESS = 0.55;

/** The colour of the light inside a cable of some colour: its own, lifted where the cable is dark. */
export function lightOf(color: string): THREE.Color {
  const light = new THREE.Color(color),
    { h, s, l } = light.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  return l < DIMMEST_LIGHTNESS ? light.setHSL(h, s, DIMMEST_LIGHTNESS, THREE.SRGBColorSpace) : light;
}

const DARK_JACKET_LIGHTNESS = 0.3;

/** The colour of the jacket itself: a black cable would be lost on the black around it, so it is a grey one. */
export function jacketOf(color: string): THREE.Color {
  const jacket = new THREE.Color(color),
    { l } = jacket.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  return l < DARK_JACKET_LIGHTNESS ? lightOf(color) : jacket;
}

/** One tempo for the whole patch: a clock ticks once a second, and its sparks are one step apart. */
export const TEMPO = { stepMm: 70, speedMm: 70 };

export const wrap = (value: number, period: number) => {
  const rest = value % period;
  return rest < 0 ? rest + period : rest;
};
const turn = (d: number, period: number) => Math.sin((d / period) * Math.PI * 2);

/** How long a jack stays lit after something with a hard front arrived. */
const AFTERGLOW_MM = 0.25 * TEMPO.speedMm;

/** Blocks of light whose fronts sit on the grid of the clock: `[front, length]`, both in steps. */
function blocks(
  steps: number,
  pulses: readonly (readonly [front: number, length: number])[],
  { dark, lit }: { dark: number; lit: number },
) {
  const periodMm = steps * TEMPO.stepMm;
  /** How far behind the nearest front that has passed, and whether that is still within its block. */
  const passed = (d: number) =>
    pulses.reduce(
      (nearest, [front, length]) => {
        const behind = wrap(front * TEMPO.stepMm - d, periodMm);
        return behind < nearest.behind ? { behind, on: behind < length * TEMPO.stepMm } : nearest;
      },
      { behind: Infinity, on: false },
    );
  return {
    periodMm,
    speedMm: TEMPO.speedMm,
    shade: (d: number): Shade => ({ light: passed(d).on ? lit : dark, sway: 0 }),
    arrival: (d: number) => Math.exp(-passed(d).behind / AFTERGLOW_MM),
  };
}

/** Long, short, short, on eight steps. */
const rhythm = (long: number, short: number) =>
  [
    [0, long],
    [3, short],
    [5, short],
  ] as const;

const hill = (d: number) => 0.5 - 0.5 * turn(d + 45, 180);
const swelling = (d: number) => 0.8 + 0.2 * turn(d, 200);

/** MIDI is words of bits: three short dashes that zigzag, sent twice as fast as the clock ticks and off its grid. */
const bits = blocks(
  2,
  [
    [0, 0.1],
    [0.2, 0.1],
    [0.4, 0.2],
  ],
  { dark: 0.03, lit: 1 },
);
const MIDI: KindDescription = {
  ...bits,
  name: 'MIDI',
  group: 'midi',
  speedMm: 2 * TEMPO.speedMm,
  lineMm: 0.7,
  around: 0,
  shade: d => ({ light: bits.shade(d).light, sway: turn(d, 28) > 0 ? 0.7 : -0.7 }),
};

export const KINDS: Record<SignalKind, KindDescription> = {
  audio: {
    name: 'Audio',
    group: 'audio',
    speedMm: TEMPO.speedMm,
    periodMm: 200,
    lineMm: 0.6,
    around: 0.12,
    shade: d => ({ light: 0.65 * swelling(d), sway: swelling(d) * turn(d, 12.5) }),
    arrival: d => (swelling(d) - 0.6) / 0.4,
  },
  control: {
    name: 'CV',
    group: 'control',
    speedMm: TEMPO.speedMm / 2,
    periodMm: 180,
    lineMm: 1.5,
    around: 1,
    shade: d => ({ light: 0.4 * hill(d), sway: 0 }),
    arrival: hill,
  },
  gate: {
    name: 'Gate',
    group: 'gate',
    lineMm: 1.25,
    around: 0,
    ...blocks(8, rhythm(1.5, 0.65), { dark: 0.03, lit: 0.9 }),
  },
  trigger: {
    name: 'Trigger',
    group: 'gate',
    lineMm: 1.25,
    around: 0,
    ...blocks(8, rhythm(0.25, 0.25), { dark: 0.03, lit: 0.95 }),
  },
  clock: { name: 'Clock', group: 'clock', lineMm: 1.3, around: 0, ...blocks(1, [[0, 0.12]], { dark: 0.03, lit: 1 }) },
  midi: MIDI,
  unknown: {
    name: 'Signal',
    group: 'unknown',
    speedMm: TEMPO.speedMm / 2,
    periodMm: 220,
    lineMm: 1.5,
    around: 0,
    shade: d => ({ light: 0.12 + 0.04 * turn(d, 220), sway: 0 }),
    arrival: () => 0,
  },
};

/** How far the pattern has moved after some time, kept within one period so that it stays precise for ever. */
export const travelled = ({ speedMm, periodMm }: KindDescription, seconds: number) => wrap(seconds * speedMm, periodMm);

/** What is seen `place` millimetres along a cable from its source, after `seconds`. */
export const shadeAt = (kind: KindDescription, place: number, seconds: number) =>
  kind.shade(wrap(place - travelled(kind, seconds), kind.periodMm));
