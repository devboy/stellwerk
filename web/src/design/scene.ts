/** How the scene looks in every situation: light, colours of its lines, and how far things come forward. Distances are in millimetres. */

/**
 * When light changes: only while something is in the hand, in focus or searched for, in the signal world, and while
 * versions are chosen, compared or built. Never on pointing or selecting. Those happen all the time, and a rack that
 * keeps changing its brightness gets restless.
 *
 * A dusk is what is left of the studio's light where nothing matters right now; `rack` is the case with everything that is in it. As light, so half of it still looks like three quarters. */
export type Dusk = { room: number; rack: number };

export const LIGHT = {
  rest: { room: 1, rack: 1 },
  /** The next jack is somewhere in the rack, so its panels stay easy to read. */
  cable: { room: 0.3, rack: 0.55 },
  modules: { room: 0.3, rack: 0.62 },
  search: { room: 0.05, rack: 0.05 },
  /** Calm behind a module and the words about it: so dark that no line of the rack runs through them. */
  focus: { room: 0.03, rack: 0.008 },
  /** Choosing between racks that are shown whole, next to a column of words. */
  choose: { room: 0.1, rack: 1 },
  /** Two racks in one: what is the same steps back, so that the differences carry the picture. */
  compare: { room: 0.05, rack: 0.2 },
  /** Step by step at the real rack: only the two modules of this step are lit. */
  guide: { room: 0.02, rack: 0.05 },
  /** Lamps and LED lines really go out, and the case is gone, so that only the signal and its modules are left. */
  signals: { room: 0.0006, rack: 0 },
} as const satisfies Record<string, Dusk>;

/** How bright a part of the light looks on a screen. For the flat view, which has no light of its own. */
export const looksLike = (light: number) => light ** (1 / 2.2);

/** A light that something above the rack asks for, with the modules that stand in it. */
export type StageLight = {
  look: 'guide' | 'compare' | 'choose' | 'search';
  instanceIds: readonly string[];
  /** The one that stands out among them. */ chosen?: string | null;
};

/**
 * A cable that matters less right now steps back, the same way wherever and in 2D and 3D: it becomes see-through, so that
 * jacks and their words can be read, and still shows where it goes. Its plugs keep more of themselves, as they say that a
 * jack is taken. `light` is what is left of its colour.
 */
export const STEPPED_BACK = { sheath: 0.22, plug: 0.45, light: 0.7 } as const;

/** Brightness of what is in the light. Slightly over the studio's own makes up for the dark around it. */
export const LIT = {
  plain: 1,
  chosen: 1.06,
  /** In the air it faces the user and not the lamps, and is still the brightest thing there is. */ carried: 1.65,
  neighbour: 0.5,
  found: 0.26,
  signals: 1.12,
  /** Between modules that stand in front of the rack. */ cables: 0.9,
} as const;

export const LINES = { edge: 0xfbfaf6, muted: 0x8d9298, warn: 0xffb52e, refuse: 0xff6a57 } as const;

/** How far a module comes out of the rack towards the user. */
export const FORWARD = { selected: 16, companion: 9, landing: 26 } as const;
