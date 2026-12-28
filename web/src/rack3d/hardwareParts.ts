import type { Control, Definition, Instance, Keyboard, Keycap, Port, Skirt } from '../generated/contracts.ts';
import { concentricControlRings } from '../hardware/concentricControls.ts';
import { FLAT_SOCKETS, XLR_CONTACTS } from '../hardware/socketShapes.ts';
import {
  anchorOutlines,
  keycapCornerMm,
  portRadius,
  roundControlRadius,
  slotBody,
  type AnchorOutlines,
} from '../hardware/controlOutline.ts';
import { isRound, resolveControlPhysicalType } from '../hardware/controlPhysicalType.ts';
import { detentAngles, leanAt, pointerAt } from '../hardware/controlPose.ts';
import { BLACK_CAP, colorValue, JACK_NUT_SHARE, markOn } from '../hardware/hardwareColor.ts';
import { isIndependentPhysicalControl } from '../hardware/physicalControlBinding.ts';
import { statedAppearance, DEFAULT_APPEARANCE, type ControlAppearance } from './controlAppearance.ts';
import { slotTravel, travelDeg, turnedBy, type Slot } from '../hardware/controlFootprint.ts';
import { panelScrews } from '../hardware/panelScrews.ts';
import { EBONY, IVORY, keyRises, pianoKeys, pitchOf } from '../hardware/pianoKeys.ts';
import type { CutShape, Shape } from './hardwareShapes.ts';
import type { Finish } from './surfaces.ts';

type Triple = readonly [number, number, number];

/** One piece of hardware in panel space: X right, Y up from the top-left corner, Z out of the panel. */
export type HardwarePart = {
  shape: Shape;
  finish: Finish;
  position: Triple;
  scale: Triple;
  color?: number;
  /** Lean away from the panel normal, in radians. */
  tilt?: number;
  /** Rotation about the panel normal, in radians. */
  turn?: number;
  /** What it goes with when the module is unfolded. Without one it stays with the panel. */
  layer?: PartLayer;
};

/** How far the parts of an unfolded module stand off from its panel, in millimetres. */
export const UNFOLDED_MM = { control: 5, jack: 2.5, board: -14 } as const;
export type PartLayer = keyof typeof UNFOLDED_MM;

/** The space a site's hardware occupies above the panel, used as its pointer target. Faders and slides are boxes, the rest round. */
export type SiteVolume =
  | { shape: 'round'; width: number; height: number; depth: number }
  /** Its width and height are its own, turned clockwise about its middle. */
  | { shape: 'box'; width: number; height: number; depth: number; angleDeg: number; cornerMm?: number };

/** `base` is the ground it stands on, from which its volume is measured. */
export type PanelSite =
  | {
      kind: 'port';
      id: string;
      x: number;
      y: number;
      base: number;
      seat: number;
      /** What it takes, where that is not a 3.5 mm plug. */
      socket?: Port['socket'];
      volume: SiteVolume | null;
    }
  | {
      kind: 'control';
      id: string;
      x: number;
      y: number;
      base: number;
      control: Control;
      physicalType: ReturnType<typeof resolveControlPhysicalType>;
      concentric: boolean;
      volume: SiteVolume | null;
    };

/** What stands on a panel and is neither jack nor control, and the room it takes. */
export type Bulk = { x: number; y: number; base: number; volume: SiteVolume };

export type PanelHardware = {
  sites: PanelSite[];
  parts: HardwarePart[];
  outlines: AnchorOutlines;
  /** Those of the parts that are caps with a level top, on which lettering can lie. */
  caps: HardwarePart[];
  bulks: Bulk[];
};
/** The metal surface pointers land on, and the slightly raised plane hardware stands on once prints are laid over it. */
export const PANEL_SURFACE_Z = 2.8;
export const PANEL_FRONT_Z = 3;
/** The ring that stands for a jack while a cable is in the hand: what is drawn and what the pointer hits. */
export const JACK_RING_MM = 5.2;
/** Pins stand close together, and a clip takes hold of the pin itself. */
const PIN_RING_MM = 3.4;
export const ringRadiusMm = (socket: Port['socket']) => (socket === 'pin' ? PIN_RING_MM : JACK_RING_MM);
const NUT_HEIGHT = 1.9;
/** How high the brass of a touch point stands, as a share of its width. */
const TOUCH_POINT_RISE = 0.45;
const SKIRT_HEIGHT = 5;
const FLANGE_HEIGHT = 2;
/** A clear skirt is a thin flat disc. */
const CLEAR_FLANGE_HEIGHT = 1;
/** How wide the hole of a quarter-inch jack is. */
const QUARTER_INCH_MM = 6.35;
const JACK_SEAT = PANEL_FRONT_Z + NUT_HEIGHT;
/** How high a pin stands out of the panel, and where on it a clip takes hold. */
const PIN_HEIGHT = 6,
  PIN_GRIP = 4.4;
/** The least room around a pin that means it: it is thinner than the pointer is steady. */
const PIN_REACH_MM = 6;
const BNC_HEIGHT = 7;
const WHITE_INSULATOR = colorValue('#e9e9e6');
const CAP_BLACK = colorValue(BLACK_CAP);

const knobHeight = (diameter: number) => Math.min(16, Math.max(5.5, diameter * 0.55 + 3));

/** What of a port, or of a socket that is none, says how it is built. */
type SocketLook = Pick<Port, 'socket' | 'turnDeg' | 'color' | 'nut' | 'sleeveColor' | 'nutColor'> &
  Partial<Pick<Port, 'direction'>>;

/** A coloured jack is a collar with a smaller nut in it; together they are as wide as a metal one. */
function jackParts(x: number, y: number, diameter: number, look: SocketLook): HardwarePart[] {
  const { color, nut: kind, sleeveColor, nutColor, socket, turnDeg = 8 } = look;
  const large = socket === '6.35';
  const nut = color ? diameter * (large ? 0.82 : JACK_NUT_SHARE) : diameter;
  // A quarter-inch jack has its wide hole whatever the size of its nut; the collar or a bare ring lines it.
  const hole = large ? Math.min(QUARTER_INCH_MM, nut * 0.75) : nut * 0.36,
    collar = large ? Math.min(nut * 0.9, hole * (sleeveColor ? 1.35 : 1.18)) : nut * 0.69;
  const parts: HardwarePart[] = [
    // A six-sided nut stands with a corner 30 degrees from upright when it is not turned.
    {
      shape: kind === 'hex' ? 'hexNut' : kind === 'slotted' || kind === 'round' ? 'smoothNut' : 'nut',
      ...(nutColor ? ({ finish: 'metal', color: colorValue(nutColor) } as const) : ({ finish: 'nickel' } as const)),
      position: [x, y, PANEL_FRONT_Z],
      scale: [nut, nut, NUT_HEIGHT],
      ...(kind === 'hex' ? { turn: ((30 - turnDeg) * Math.PI) / 180 } : {}),
    },
    ...(sleeveColor || large
      ? ([
          {
            shape: 'capInsert',
            ...(sleeveColor
              ? ({ finish: 'plastic', color: colorValue(sleeveColor) } as const)
              : ({ finish: 'nickel' } as const)),
            position: [x, y, PANEL_FRONT_Z],
            scale: [collar, collar, NUT_HEIGHT * 1.15],
          },
          {
            shape: 'disc',
            finish: 'bore',
            position: [x, y, PANEL_FRONT_Z + NUT_HEIGHT * 1.15 + 0.02],
            scale: [hole, hole, 1],
          },
        ] satisfies HardwarePart[])
      : ([
          // A finished nut keeps a ring of bare metal around the hole.
          nutColor
            ? {
                shape: 'sleeve',
                finish: 'nickel',
                position: [x, y, PANEL_FRONT_Z],
                scale: [nut * 0.7, nut * 0.7, NUT_HEIGHT * 1.02],
              }
            : {
                shape: 'sleeve',
                finish: 'rubber',
                position: [x, y, PANEL_FRONT_Z],
                scale: [nut * 0.64, nut * 0.64, NUT_HEIGHT * 0.8],
              },
          { shape: 'disc', finish: 'bore', position: [x, y, PANEL_FRONT_Z + 0.2], scale: [nut * 0.62, nut * 0.62, 1] },
        ] satisfies HardwarePart[])),
  ];
  // The two notches a spanner takes.
  if (kind === 'slotted')
    for (const degrees of [turnDeg, turnDeg + 180]) {
      const angle = (degrees * Math.PI) / 180;
      parts.push({
        shape: 'box',
        finish: 'bore',
        position: [x + Math.sin(angle) * nut * 0.4, y + Math.cos(angle) * nut * 0.4, PANEL_FRONT_Z + NUT_HEIGHT - 0.3],
        scale: [nut * 0.08, nut * 0.14, 0.34],
        turn: -angle,
      });
    }
  if (color)
    parts.push({
      shape: 'jackCollar',
      finish: 'plastic',
      color: colorValue(color),
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter, diameter, NUT_HEIGHT * 0.7],
    });
  return parts;
}

/** A bayonet socket: a metal barrel with its two studs, a white insulator and the hole for the pin. */
function bncParts(x: number, y: number, diameter: number, { turnDeg = 0 }: SocketLook): HardwarePart[] {
  const top = PANEL_FRONT_Z + BNC_HEIGHT;
  const studs = [turnDeg - 90, turnDeg + 90].map((degrees): HardwarePart => {
    const angle = (degrees * Math.PI) / 180;
    return {
      shape: 'button',
      finish: 'nickel',
      position: [x + Math.sin(angle) * diameter * 0.36, y + Math.cos(angle) * diameter * 0.36, top - 2],
      scale: [diameter * 0.16, diameter * 0.16, 1.4],
    };
  });
  return [
    { shape: 'hexNut', finish: 'nickel', position: [x, y, PANEL_FRONT_Z], scale: [diameter, diameter, NUT_HEIGHT] },
    {
      shape: 'sleeve',
      finish: 'nickel',
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter * 0.66, diameter * 0.66, BNC_HEIGHT],
    },
    ...studs,
    {
      shape: 'sleeve',
      finish: 'paint',
      color: WHITE_INSULATOR,
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter * 0.46, diameter * 0.46, BNC_HEIGHT - 1],
    },
    { shape: 'disc', finish: 'bore', position: [x, y, top - 0.95], scale: [diameter * 0.2, diameter * 0.2, 1] },
  ];
}

/**
 * A five-pin DIN socket: five pins on a half circle in the black insert, on a metal flange with its two screws, or as
 * "din-ring" in a wide round ring, whose top they lie below.
 */
function dinParts(x: number, y: number, diameter: number, { color, socket, turnDeg = 0 }: SocketLook): HardwarePart[] {
  const ring = socket === 'din-ring',
    radius = diameter / 2,
    top = PANEL_FRONT_Z + NUT_HEIGHT * (ring ? 0.8 : 1),
    // How much larger the insert is in a ring than on a flange.
    k = ring ? 1.34 : 1;
  const at = (degrees: number, share: number, z: number): Triple => {
    const angle = ((degrees + turnDeg) * Math.PI) / 180;
    return [x + Math.sin(angle) * radius * share, y + Math.cos(angle) * radius * share, z];
  };
  const body = color ? ({ finish: 'plastic', color: colorValue(color) } as const) : ({ finish: 'nickel' } as const);
  return [
    ...(ring
      ? [
          {
            shape: 'hoop',
            ...body,
            position: [x, y, PANEL_FRONT_Z],
            scale: [diameter, diameter, NUT_HEIGHT],
          } as const,
        ]
      : [
          {
            shape: 'button',
            ...body,
            position: [x, y, PANEL_FRONT_Z],
            scale: [diameter, diameter, NUT_HEIGHT],
          } as const,
          {
            shape: 'sleeve',
            finish: 'nickel',
            position: [x, y, top - 0.4],
            scale: [diameter * 0.66, diameter * 0.66, 0.6],
          } as const,
        ]),
    {
      shape: 'disc',
      finish: 'bore',
      position: [x, y, top + 0.02],
      scale: [diameter * 0.56 * k, diameter * 0.56 * k, 1],
    },
    // The notch that keys the plug.
    {
      shape: 'box',
      finish: 'steel',
      position: at(0, 0.48 * k, top),
      turn: (-turnDeg * Math.PI) / 180,
      scale: [diameter * 0.09 * k, diameter * 0.08 * k, 0.15],
    },
    ...[-90, -135, 180, 135, 90].map((degrees): HardwarePart => ({
      shape: 'disc',
      finish: 'steel',
      position: at(degrees, 0.34 * k, top + 0.05),
      scale: [diameter * 0.08 * k, diameter * 0.08 * k, 1],
    })),
    ...(ring ? [] : [-90, 90]).map((degrees): HardwarePart => ({
      shape: 'screw',
      finish: 'nickel',
      position: at(degrees, 0.82, top - 0.5),
      scale: [diameter * 0.2, diameter * 0.2, 0.9],
    })),
  ];
}

/** An XLR socket: a wide ring around an insert with pins in an output and holes in an input; "combo" takes a quarter-inch plug too. */
function xlrParts(
  x: number,
  y: number,
  diameter: number,
  { color = '#17181a', direction, socket, turnDeg = 0 }: SocketLook,
): HardwarePart[] {
  const input = direction !== 'out',
    top = PANEL_FRONT_Z + NUT_HEIGHT * 0.8;
  /** A spot `share` of the diameter from the middle, at a clock angle from the key. */
  const at = (degrees: number, share: number) => {
    const angle = ((degrees + turnDeg) * Math.PI) / 180;
    return [x + Math.sin(angle) * diameter * share, y + Math.cos(angle) * diameter * share] as const;
  };
  return [
    {
      shape: 'hoop',
      finish: 'plastic',
      color: colorValue(color),
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter, diameter, NUT_HEIGHT],
    },
    {
      shape: 'capInsert',
      ...(input ? ({ finish: 'plastic', color: 0x232528 } as const) : ({ finish: 'bore' } as const)),
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter * 0.78, diameter * 0.78, input ? NUT_HEIGHT * 0.8 : 0.2],
    },
    {
      shape: 'box',
      finish: input ? 'bore' : 'steel',
      position: [...at(0, 0.35), input ? top : PANEL_FRONT_Z + 0.2],
      scale: [diameter * 0.12, diameter * 0.08, 0.1],
      turn: (-turnDeg * Math.PI) / 180,
    },
    ...XLR_CONTACTS[socket === 'combo' ? 'combo' : 'xlr'].map((degrees): HardwarePart => {
      const spot = at(degrees, 0.23);
      return input
        ? { shape: 'disc', finish: 'bore', position: [...spot, top + 0.03], scale: [diameter * 0.1, diameter * 0.1, 1] }
        : {
            shape: 'button',
            finish: 'nickel',
            position: [...spot, PANEL_FRONT_Z],
            scale: [diameter * 0.1, diameter * 0.1, NUT_HEIGHT * 0.9],
          };
    }),
    ...(socket === 'combo'
      ? ([
          {
            shape: 'disc',
            finish: 'bore',
            position: [x, y, top + 0.05],
            scale: [QUARTER_INCH_MM, QUARTER_INCH_MM, 1],
          },
        ] satisfies HardwarePart[])
      : []),
  ];
}

/** How far the shell of a phono jack stands out. */
const RCA_HEIGHT = 7.5;

/** A phono jack: a bright shell filled with an insulator in the colour of its channel. */
function rcaParts(x: number, y: number, diameter: number, { color = '#e9e9e6' }: SocketLook): HardwarePart[] {
  const centre = diameter * 0.36;
  return [
    { shape: 'nut', finish: 'nickel', position: [x, y, PANEL_FRONT_Z], scale: [diameter * 1.25, diameter * 1.25, 1.2] },
    { shape: 'sleeve', finish: 'nickel', position: [x, y, PANEL_FRONT_Z], scale: [diameter, diameter, RCA_HEIGHT] },
    {
      shape: 'capInsert',
      finish: 'plastic',
      color: colorValue(color),
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter * 0.76, diameter * 0.76, RCA_HEIGHT - 0.5],
    },
    {
      shape: 'disc',
      finish: 'bore',
      position: [x, y, PANEL_FRONT_Z + RCA_HEIGHT - 0.45],
      scale: [centre, centre, 1],
    },
  ];
}

/** A USB or HDMI socket, lying unless turned: its shell, the hole and the tongue; the diameter is its width. */
function flatParts(x: number, y: number, width: number, { socket, color, turnDeg = 0 }: SocketLook): HardwarePart[] {
  const form = FLAT_SOCKETS[socket!]!,
    angle = (turnDeg * Math.PI) / 180,
    round = form.outline === 'oval';
  const piece = (
    shape: Shape,
    across: number,
    along: number,
    down: number,
    base: number,
    rise: number,
    made: Pick<HardwarePart, 'finish' | 'color'>,
  ): HardwarePart => ({
    shape,
    ...made,
    position: [x - Math.sin(angle) * width * down, y - Math.cos(angle) * width * down, PANEL_FRONT_Z + base],
    scale: [width * across, width * along, rise],
    turn: -angle,
  });
  // An oval is a domed bar stretched to each size; a cut outline is as wide as 1 and scaled alike both ways.
  const cut = (part: 'Shell' | 'Hole', [across, along]: readonly [number, number], base: number, rise: number) => {
    const made = { finish: part === 'Shell' ? 'nickel' : 'bore' } as const;
    return round
      ? piece('button', across, along, 0, base, rise, made)
      : piece(`socket${part}/${socket!}`, 1, 1, 0, base, rise, made);
  };
  const tongue = { finish: 'plastic', color: colorValue(color ?? form.color) } as const;
  return [
    cut('Shell', [1, form.height], 0, 0.8),
    cut('Hole', form.hole, 0.8, 0.02),
    piece(round ? 'button' : 'box', ...form.tongue, 0.8, 0.05, tongue),
  ];
}

/** An optical socket: a square black body and the door that closes its hole, in `color` where a cap sits in it. */
function toslinkParts(x: number, y: number, width: number, { color, turnDeg = 0 }: SocketLook): HardwarePart[] {
  const form = FLAT_SOCKETS.toslink!;
  const piece = (side: number, base: number, rise: number, made: Pick<HardwarePart, 'finish' | 'color'>) => ({
    shape: 'box' as const,
    ...made,
    position: [x, y, PANEL_FRONT_Z + base] as const,
    scale: [width * side, width * side, rise] as const,
    turn: (-turnDeg * Math.PI) / 180,
  });
  return [
    piece(1, 0, 1.6, { finish: 'plastic', color: colorValue(form.body!) }),
    piece(form.hole[0], 1.6, 0.02, { finish: 'bore' }),
    piece(form.tongue[0], 1.6, 0.1, { finish: 'plastic', color: colorValue(color ?? form.color) }),
  ];
}

/** A bare metal post on a washer, rounded at the top. */
function pinParts(x: number, y: number, diameter: number, { color }: SocketLook): HardwarePart[] {
  const post = Math.min(diameter * 0.55, 2);
  return [
    {
      shape: 'collar',
      ...(color ? ({ finish: 'plastic', color: colorValue(color) } as const) : ({ finish: 'nickel' } as const)),
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter, diameter, 0.8],
    },
    { shape: 'button', finish: 'nickel', position: [x, y, PANEL_FRONT_Z], scale: [post, post, PIN_HEIGHT] },
  ];
}

/** What a jack is built as, by its socket; without one it is a small jack. */
const SOCKET_PARTS: Record<string, typeof jackParts> = {
  din: dinParts,
  'din-ring': dinParts,
  xlr: xlrParts,
  combo: xlrParts,
  rca: rcaParts,
  bnc: bncParts,
  ...Object.fromEntries(Object.keys(FLAT_SOCKETS).map(socket => [socket, flatParts])),
  toslink: toslinkParts,
  pin: pinParts,
};

/** How far a socket stands out where that is more than a nut. */
const SOCKET_HEIGHTS: Record<string, number> = { rca: RCA_HEIGHT, bnc: BNC_HEIGHT, pin: PIN_HEIGHT };

const GRIP_SHAPES: Partial<Record<string, CutShape | 'knob' | 'knobSmooth'>> = {
  knurled: 'knob',
  fluted: 'knobFluted',
  scalloped: 'knobScalloped',
  notched: 'knobNotched',
  keyed: 'knobKeyed',
  lobed: 'knobLobed',
  faceted: 'knobFaceted',
  smooth: 'knobSmooth',
  beak: 'knobSmooth',
  bar: 'knobSmooth',
};
const FACE_SHARES: Partial<Record<string, number>> = { smooth: 0.74, bar: 0.42, lobed: 0.74 };
/** How far a handle stands above its knob. */
const BAR_HEIGHT = 2.4;

/** A turning foot under a knob: its disc, the dot on it, a ridge, and the stretch of a tab that runs on to its rim. */
function flangeParts(
  x: number,
  y: number,
  diameter: number,
  { color, knob: share, dot, sign, ribs, finish }: Skirt,
  { mark, markColor }: Control,
  look: ControlAppearance,
  turn: number,
): HardwarePart[] {
  const clear = finish === 'clear',
    thick = clear ? CLEAR_FLANGE_HEIGHT : FLANGE_HEIGHT,
    top = PANEL_FRONT_Z + thick;
  const at = (reach: number, z: number): Triple => [
    x + Math.sin(turn) * diameter * reach,
    y + Math.cos(turn) * diameter * reach,
    z,
  ];
  return [
    {
      shape: ribs ? `knobNotched/${ribs}` : 'capInsert',
      finish: clear ? 'smoked' : (finish ?? 'plastic'),
      color: colorValue(color),
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter, diameter, thick],
    },
    // The lit edge of a clear disc.
    ...(clear
      ? [{ shape: 'ring', finish: 'steel', position: [x, y, top + 0.05], scale: [diameter, diameter, 1] } as const]
      : []),
    ...(dot
      ? [
          sign === 'triangle'
            ? ({
                shape: 'triangle',
                finish: 'paint',
                color: colorValue(dot),
                // Its base, towards the knob; the tip points outwards.
                position: at((1 + share) / 4 - (1 - share) * 0.17, top),
                turn: -turn,
                scale: [diameter * (1 - share) * 0.22, diameter * (1 - share) * 0.35, 0.3],
              } satisfies HardwarePart)
            : ({
                shape: 'disc',
                finish: 'paint',
                color: colorValue(dot),
                position: at((1 + share) / 4, top + 0.05),
                scale: [diameter * (1 - share) * 0.3, diameter * (1 - share) * 0.3, 1],
              } satisfies HardwarePart),
        ]
      : []),
    ...(mark === 'ridge'
      ? ([
          {
            shape: 'indicator',
            finish: 'button',
            color: colorValue(color),
            position: at(share * 0.4, PANEL_FRONT_Z),
            turn: -turn,
            scale: [diameter * 0.11, diameter * (0.49 - share * 0.4), FLANGE_HEIGHT + 1.8],
          },
          {
            shape: 'indicator',
            finish: 'paint',
            color: colorValue(markColor ?? markOn(color)),
            position: at(share * 0.5, top + 1.8),
            turn: -turn,
            scale: [diameter * 0.035, diameter * (0.47 - share * 0.5), 0.15],
          },
        ] satisfies HardwarePart[])
      : []),
    ...(mark === 'tab' || mark === 'stripe'
      ? [
          {
            shape: 'indicator',
            finish: 'paint',
            color: markColor ? colorValue(markColor) : look.pointer,
            position: at(share * 0.42, top - 0.2),
            turn: -turn,
            scale: [diameter * share * (mark === 'tab' ? 0.18 : 0.06), diameter * (0.49 - share * 0.42), 0.4],
          } satisfies HardwarePart,
        ]
      : []),
  ];
}

/** The line, dot, tab or lug that shows where a knob points, `reach` being the radius it starts or sits at. */
function pointerParts(
  x: number,
  y: number,
  top: number,
  diameter: number,
  { mark = 'line', markColor, grip, faceShare = FACE_SHARES[grip ?? ''] ?? 0.7 }: Control,
  look: ControlAppearance,
  turn: number,
  line: { from: number; to: number },
  /** How far out a raised bar reaches: wider than the knob where it stands on a skirt. */
  rim: number,
): HardwarePart[] {
  // A ridge is part of the skirt the knob stands on.
  if (mark === 'none' || mark === 'ridge') return [];
  const color = markColor ? colorValue(markColor) : look.pointer;
  const at = (share: number, z: number): Triple => [
    x + Math.sin(turn) * diameter * share,
    y + Math.cos(turn) * diameter * share,
    z,
  ];
  // A dot on the grip, outside the face.
  if (mark === 'pip')
    return [
      {
        shape: 'disc',
        finish: 'paint',
        color,
        position: at(Math.min((1 + faceShare) / 4, 0.4), top + 0.05),
        scale: [diameter * 0.1, diameter * 0.1, 1],
      },
    ];
  if (mark === 'bar')
    return [
      {
        shape: 'indicator',
        finish: 'paint',
        color,
        position: at(0.04, top - 0.1),
        turn: -turn,
        scale: [diameter * 0.13, rim * 0.49 - diameter * 0.04, 2],
      },
    ];
  if (mark === 'dot')
    return [
      {
        shape: 'disc',
        finish: 'paint',
        color,
        position: at(0.23, top + 0.35),
        scale: [diameter * 0.11, diameter * 0.11, 1],
      },
    ];
  if (mark === 'lug') {
    return [
      {
        shape: 'button',
        finish: 'plastic',
        color: markColor ? color : look.body,
        position: at(0.5, PANEL_FRONT_Z),
        scale: [diameter * 0.22, diameter * 0.22, 2.2],
      },
      {
        shape: 'disc',
        finish: 'bore',
        position: at(0.5, PANEL_FRONT_Z + 2.25),
        scale: [diameter * 0.09, diameter * 0.09, 1],
      },
    ];
  }
  // A thin line on the grip, from the face to the rim.
  if (mark === 'stripe')
    return [
      {
        shape: 'indicator',
        finish: 'paint',
        color,
        position: at(faceShare / 2, top - 0.1),
        turn: -turn,
        scale: [Math.max(0.35, diameter * 0.05), diameter * (0.49 - faceShare / 2), 0.5],
      },
    ];
  // Its tip points outwards, to the edge of the face.
  if (mark === 'triangle')
    return [
      {
        shape: 'triangle',
        finish: 'paint',
        color,
        position: at(0.23, top + 0.1),
        turn: -turn,
        scale: [diameter * 0.16, diameter * 0.15, 0.35],
      },
    ];
  const { from, to, width } = mark === 'tab' ? { from: 0.33, to: 0.49, width: 0.18 } : { ...line, width: 0.06 };
  return [
    {
      shape: 'indicator',
      finish: 'paint',
      color,
      position: at(from, top - 0.1),
      turn: -turn,
      scale: [Math.max(0.5, diameter * width), diameter * (to - from), 0.5],
    },
  ];
}

function knobParts(
  x: number,
  y: number,
  base: number,
  diameter: number,
  height: number,
  control: Control,
  look: ControlAppearance,
  turn: number,
  line = { from: 0.14, to: 0.395 },
  rim = diameter,
): HardwarePart[] {
  const { grip, flutes, faceShare = FACE_SHARES[grip ?? ''] ?? 0.7 } = control;
  const capDiameter = diameter * faceShare,
    bar = grip === 'bar',
    // A handle takes the upper part of the knob's height.
    bodyHeight = bar ? height - BAR_HEIGHT : height,
    top = base + height;
  const body = GRIP_SHAPES[grip ?? ''] ?? (look.bodyFinish === 'plastic' ? 'knob' : 'knobSmooth');
  const cut = (shape: CutShape): Shape => (flutes ? `${shape}/${flutes}` : shape);
  const parts: HardwarePart[] = [
    {
      shape: body === 'knob' || body === 'knobSmooth' ? body : cut(body),
      // A lobed knob is glossy.
      finish: grip === 'lobed' && look.bodyFinish === 'plastic' ? 'button' : look.bodyFinish,
      color: look.body,
      position: [x, y, base],
      scale: [diameter, diameter, bodyHeight],
    },
    ...(bar
      ? [
          {
            shape: 'box',
            finish: look.bodyFinish,
            color: look.body,
            position: [x, y, base + bodyHeight],
            scale: [diameter * 0.3, diameter * 0.94, BAR_HEIGHT],
            turn: -turn,
          } satisfies HardwarePart,
        ]
      : []),
    ...pointerParts(
      x,
      y,
      grip === 'lobed' ? top - 0.3 : top,
      diameter,
      control,
      look,
      turn,
      bar ? { from: faceShare * 0.57, to: 0.46 } : line,
      rim,
    ),
  ];
  // A lobed knob is one piece unless its cap has a colour of its own.
  if (look.cap !== look.body && (grip !== 'lobed' || control.color)) {
    parts.push({
      shape: grip === 'faceted' ? cut('capFaceted') : 'capInsert',
      finish: look.capFinish,
      color: look.cap,
      position: [x, y, top - 0.15],
      scale: [capDiameter, capDiameter, 0.45],
    });
  }
  return parts;
}

/** Where in its nut a lever starts. */
const LEVER_BASE = 2.2;

/** `lean` runs from down (-1) to up (1). A coloured lever is plastic, a bare one metal. */
function toggleParts(
  x: number,
  y: number,
  radius: number,
  lean: number,
  { color, collar, nut: kind, nutColor, riseMm }: Control,
): HardwarePart[] {
  const nut = radius * 2,
    reach = riseMm ? riseMm - LEVER_BASE : Math.min(8.5, radius * 2.6),
    finished = nutColor ? ({ finish: 'metal', color: colorValue(nutColor) } as const) : ({ finish: 'nickel' } as const);
  return [
    ...(collar
      ? [
          {
            shape: 'jackCollar',
            finish: 'plastic',
            color: colorValue(collar),
            position: [x, y, PANEL_FRONT_Z],
            scale: [nut * 1.28, nut * 1.28, 0.8],
          } satisfies HardwarePart,
        ]
      : []),
    ...(kind === 'round'
      ? ([
          { shape: 'smoothNut', ...finished, position: [x, y, PANEL_FRONT_Z], scale: [nut, nut, 2.4] },
          { shape: 'disc', finish: 'steel', position: [x, y, PANEL_FRONT_Z + 1.6], scale: [nut * 0.64, nut * 0.64, 1] },
        ] satisfies HardwarePart[])
      : [{ shape: 'toggleNut', ...finished, position: [x, y, PANEL_FRONT_Z], scale: [nut, nut, 3] } as const]),
    {
      shape: 'bat',
      ...(color ? ({ finish: 'plastic', color: colorValue(color) } as const) : ({ finish: 'nickel' } as const)),
      position: [x, y, PANEL_FRONT_Z + LEVER_BASE],
      scale: [radius * 0.72, radius * 0.72, reach],
      tilt: -0.24 * lean,
    },
  ];
}

const rim = (bezel: string | undefined) =>
  bezel ? ({ finish: 'plastic', color: colorValue(bezel) } as const) : ({ finish: 'rubber' } as const);

const keyFinish = ({ capFinish }: ControlAppearance): Finish => (capFinish === 'plastic' ? 'button' : capFinish);

/** How high the rim around a button or key stands: below the top of the lowest. */
const rimHeight = (rise: number) => Math.min(1.1, rise / 2);

function buttonParts(
  x: number,
  y: number,
  diameter: number,
  rise: number,
  look: ControlAppearance,
  bezel?: string,
): HardwarePart[] {
  return [
    {
      shape: 'collar',
      ...rim(bezel),
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter, diameter, rimHeight(rise)],
    },
    {
      shape: 'button',
      finish: keyFinish(look),
      color: look.cap,
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter * 0.84, diameter * 0.84, rise],
    },
  ];
}

/** A rectangular key on its rim; an oval one has fully rounded ends, a dished one a ring around its hollow. */
function keyParts(
  x: number,
  y: number,
  { widthMm: width, heightMm: height, oval, dish, point }: Keycap,
  rise: number,
  look: ControlAppearance,
  bezel?: string,
): HardwarePart[] {
  if (point) {
    const side = point === 'left' ? -1 : 1;
    // A smaller triangle shares the middle of weight, a third of the way from the flat side.
    const triangle = (share: number, high: number) => ({
      shape: 'triangle' as const,
      position: [x - side * width * (1 / 6 + share / 3), y, PANEL_FRONT_Z] as const,
      turn: (-side * Math.PI) / 2,
      scale: [height * share, width * share, high] as const,
    });
    return [
      { ...triangle(1, rimHeight(rise)), ...rim(bezel) },
      { ...triangle(0.82, rise), finish: keyFinish(look), color: look.cap },
    ];
  }
  const shape = oval ? 'button' : 'keycap',
    hollow = Math.min(width, height) * 0.6;
  return [
    { shape, ...rim(bezel), position: [x, y, PANEL_FRONT_Z], scale: [width, height, rimHeight(rise)] },
    {
      shape,
      finish: keyFinish(look),
      color: look.cap,
      position: [x, y, PANEL_FRONT_Z],
      scale: [width - KEY_RIM, height - KEY_RIM, rise],
    },
    ...(dish
      ? [
          {
            shape: 'ring',
            finish: 'steel',
            position: [x, y, PANEL_FRONT_Z + rise + 0.05],
            scale: [hollow, hollow, 1],
          } satisfies HardwarePart,
        ]
      : []),
  ];
}

/** How far a button or key stands out of the panel, and a rocker, where the library does not say. */
const KEY_RISE = 2.7,
  ROCKER_RISE = 3.4,
  KEY_RIM = 0.9;

/** Whether the top of a key is one level field. */
const isLevel = ({ oval, point, dish }: Keycap) => !oval && !point && !dish;

/**
 * The corners of what a cap has for lettering, counterclockwise: just above its top, clear of its rounded corners and
 * leaning with it.
 */
export function capTop({
  position: [x, y, z],
  scale: [width, height, rise],
  tilt = 0,
  turn = 0,
}: HardwarePart): Triple[] {
  const share = 0.44,
    above = rise + 0.03;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([right, up]) => {
    const across = right! * width * share,
      along = up! * height * share * Math.cos(tilt) - above * Math.sin(tilt);
    return [
      x + across * Math.cos(turn) - along * Math.sin(turn),
      y + across * Math.sin(turn) + along * Math.cos(turn),
      z + up! * height * share * Math.sin(tilt) + above * Math.cos(tilt),
    ];
  });
}

/** A rocker on its frame, the end it leans to pressed in. Laid out to travel bottom to top, like a lever. */
function rockerParts(
  x: number,
  y: number,
  { widthMm, heightMm }: Keycap,
  rise: number,
  lean: number,
  angleDeg: number,
  look: ControlAppearance,
): HardwarePart[] {
  const sideways = Math.abs(Math.sin((angleDeg * Math.PI) / 180)) > 0.7;
  const [across, along] = sideways ? [heightMm, widthMm] : [widthMm, heightMm];
  return [
    { shape: 'keycap', ...rim(undefined), position: [x, y, PANEL_FRONT_Z], scale: [across, along, rimHeight(rise)] },
    {
      shape: 'keycap',
      finish: keyFinish(look),
      color: look.cap,
      position: [x, y, PANEL_FRONT_Z + 0.4],
      scale: [across - 1.4, along - 1.4, rise - 0.4],
      tilt: -0.17 * lean,
    },
  ];
}

/** Slots and levers are laid out bottom-to-top; one that travels another way is turned about its middle. */
function turned(parts: HardwarePart[], x: number, y: number, angleDeg: number): HardwarePart[] {
  if (!angleDeg) return parts;
  return parts.map(part => {
    const [px, py, pz] = part.position,
      [across, along] = turnedBy(angleDeg, px - x, py - y);
    return { ...part, position: [x + across, y + along, pz], turn: (-angleDeg * Math.PI) / 180 };
  });
}

function faderParts(
  x: number,
  y: number,
  { width, length, capWidth, capLength }: Slot,
  travel: number,
  color = BLACK_CAP,
): HardwarePart[] {
  const capY = y + (travel - 0.5) * (length - capLength);
  return [
    // Opaque, so it hides the printed slot and the printed cap in it.
    { shape: 'box', finish: 'bore', position: [x, y, PANEL_FRONT_Z], scale: [width, length, 0.12] },
    { shape: 'box', finish: 'steel', position: [x, capY, PANEL_FRONT_Z], scale: [Math.min(1.1, width), 2.2, 3] },
    {
      shape: 'faderCap',
      finish: 'plastic',
      color: colorValue(color),
      position: [x, capY, PANEL_FRONT_Z + 2],
      scale: [capWidth, capLength, 5],
    },
    {
      shape: 'box',
      finish: 'paint',
      color: colorValue(markOn(color)),
      position: [x, capY, PANEL_FRONT_Z + 5.3],
      scale: [capWidth * 1.01, 0.55, 0.45],
    },
  ];
}

function slideParts(
  x: number,
  y: number,
  { width, length, capWidth, capLength }: Slot,
  travel: number,
  color = BLACK_CAP,
): HardwarePart[] {
  const capY = y + (travel - 0.5) * (length - capLength);
  return [
    { shape: 'box', finish: 'bore', position: [x, y, PANEL_FRONT_Z], scale: [width, length, 0.12] },
    {
      shape: 'slideCap',
      finish: 'plastic',
      color: colorValue(color),
      position: [x, capY, PANEL_FRONT_Z + 0.1],
      scale: [capWidth, capLength, 2.6],
    },
    {
      shape: 'box',
      finish: 'paint',
      color: colorValue(markOn(color)),
      position: [x, capY, PANEL_FRONT_Z + 2.65],
      scale: [capWidth * 1.01, 0.55, 0.2],
    },
  ];
}

function touchpadParts(x: number, y: number, diameter: number): HardwarePart[] {
  return [
    { shape: 'disc', finish: 'touchFill', position: [x, y, PANEL_FRONT_Z + 0.02], scale: [diameter, diameter, 1] },
    { shape: 'ring', finish: 'touchEdge', position: [x, y, PANEL_FRONT_Z + 0.05], scale: [diameter, diameter, 1] },
  ];
}

/** A glossy oval cap on a stem, in place of the ridged block. */
function ballParts(
  x: number,
  y: number,
  { width, length, capWidth, capLength }: Slot,
  travel: number,
  color = BLACK_CAP,
): HardwarePart[] {
  const capY = y + (travel - 0.5) * (length - capLength);
  return [
    { shape: 'box', finish: 'bore', position: [x, y, PANEL_FRONT_Z], scale: [width, length, 0.12] },
    { shape: 'box', finish: 'steel', position: [x, capY, PANEL_FRONT_Z], scale: [Math.min(1.1, width), 2.2, 3] },
    {
      shape: 'ballCap',
      finish: 'button',
      color: colorValue(color),
      position: [x, capY, PANEL_FRONT_Z + 2],
      scale: [capWidth, capLength, 5],
    },
  ];
}

/** A plain block on a flat slot with a lamp in it, in the mark's colour. */
function litParts(
  x: number,
  y: number,
  { width, length, capWidth, capLength }: Slot,
  travel: number,
  color = BLACK_CAP,
  markColor = markOn(color),
): HardwarePart[] {
  const capY = y + (travel - 0.5) * (length - capLength);
  return [
    { shape: 'box', finish: 'bore', position: [x, y, PANEL_FRONT_Z], scale: [width, length, 0.12] },
    {
      shape: 'box',
      finish: 'plastic',
      color: colorValue(color),
      position: [x, capY, PANEL_FRONT_Z],
      scale: [capWidth, capLength, 3],
    },
    {
      shape: 'box',
      finish: 'paint',
      color: colorValue(markColor),
      position: [x, capY, PANEL_FRONT_Z + 3],
      scale: [capWidth * 0.6, capLength * 0.6, 0.6],
    },
  ];
}

/** A smooth rounded block on a flat slot with a line across it. */
function roundedParts(
  x: number,
  y: number,
  { width, length, capWidth, capLength }: Slot,
  travel: number,
  color = BLACK_CAP,
  markColor = markOn(color),
): HardwarePart[] {
  const capY = y + (travel - 0.5) * (length - capLength);
  return [
    { shape: 'box', finish: 'bore', position: [x, y, PANEL_FRONT_Z], scale: [width, length, 0.12] },
    {
      shape: 'keycap',
      finish: 'button',
      color: colorValue(color),
      position: [x, capY, PANEL_FRONT_Z],
      scale: [capWidth, capLength, 3.4],
    },
    {
      shape: 'box',
      finish: 'paint',
      color: colorValue(markColor),
      position: [x, capY, PANEL_FRONT_Z + 3.4],
      scale: [capWidth * 0.86, capLength * 0.18, 0.15],
    },
  ];
}

/** How far the cap of a crossfader stands out. */
const CROSSFADER_HEIGHT = 9;

/** A tall cap on a stem, hollowed for a finger on each side, with a line across its top. */
function crossfaderParts(
  x: number,
  y: number,
  { width, length, capWidth, capLength }: Slot,
  travel: number,
  color = BLACK_CAP,
  markColor = markOn(color),
): HardwarePart[] {
  const capY = y + (travel - 0.5) * (length - capLength);
  return [
    { shape: 'box', finish: 'bore', position: [x, y, PANEL_FRONT_Z], scale: [width, length, 0.12] },
    { shape: 'box', finish: 'steel', position: [x, capY, PANEL_FRONT_Z], scale: [Math.min(1.1, width), 2.2, 3] },
    {
      shape: 'crossfaderCap',
      finish: 'plastic',
      color: colorValue(color),
      position: [x, capY, PANEL_FRONT_Z + 1],
      scale: [capWidth, capLength, CROSSFADER_HEIGHT - 1],
    },
    {
      shape: 'box',
      finish: 'paint',
      color: colorValue(markColor),
      position: [x, capY, PANEL_FRONT_Z + CROSSFADER_HEIGHT - 0.05],
      scale: [capWidth * 0.9, capLength * 0.09, 0.1],
    },
  ];
}

/** The caps that take the colour of a mark as well. */
const MARKED_CAPS: Record<string, typeof litParts> = {
  lit: litParts,
  rounded: roundedParts,
  crossfader: crossfaderParts,
};

/** A soft pad to be played: matt, on a rim of its own. */
const PAD_RISE = 3.6;
function padParts(
  x: number,
  y: number,
  { widthMm, heightMm }: Keycap,
  rise: number,
  look: ControlAppearance,
  bezel?: string,
): HardwarePart[] {
  return [
    {
      shape: 'keycap',
      ...rim(bezel),
      position: [x, y, PANEL_FRONT_Z],
      scale: [widthMm, heightMm, Math.min(1, rise / 2)],
    },
    {
      shape: 'pad',
      finish: 'paint',
      color: look.cap,
      position: [x, y, PANEL_FRONT_Z],
      scale: [widthMm - 1.2, heightMm - 1.2, rise],
    },
  ];
}

/** How high the stick of a joystick stands. */
const stickHeight = (diameter: number, long: boolean) =>
  long ? Math.min(30, diameter * 0.9) : Math.min(14, Math.max(6, diameter * 0.6));

/** A round well, and out of it a long black stick on a chrome pivot. */
function longStickParts(x: number, y: number, diameter: number): HardwarePart[] {
  const height = stickHeight(diameter, true),
    across = (share: number) => diameter * share,
    black = { finish: 'button', color: CAP_BLACK } as const;
  return [
    { shape: 'hoop', ...black, position: [x, y, PANEL_FRONT_Z], scale: [diameter, diameter, 2.4] },
    { shape: 'disc', finish: 'bore', position: [x, y, PANEL_FRONT_Z + 0.2], scale: [across(0.74), across(0.74), 1] },
    { shape: 'ball', finish: 'nickel', position: [x, y, PANEL_FRONT_Z + 0.2], scale: [across(0.36), across(0.36), 4] },
    { shape: 'bat', finish: 'nickel', position: [x, y, PANEL_FRONT_Z + 3], scale: [across(0.17), across(0.17), 7] },
    {
      shape: 'button',
      ...black,
      position: [x, y, PANEL_FRONT_Z + 8],
      scale: [across(0.3), across(0.3), height - 8],
    },
  ];
}

/** A round base with a boot, and in it a short stick that rests upright. */
function joystickParts(x: number, y: number, diameter: number): HardwarePart[] {
  const height = stickHeight(diameter, false),
    across = (share: number) => diameter * share;
  return [
    {
      shape: 'button',
      finish: 'button',
      color: CAP_BLACK,
      position: [x, y, PANEL_FRONT_Z],
      scale: [diameter, diameter, 1.4],
    },
    {
      shape: 'button',
      finish: 'button',
      color: CAP_BLACK,
      position: [x, y, PANEL_FRONT_Z + 1],
      scale: [across(0.56), across(0.56), 2.4],
    },
    {
      shape: 'bat',
      finish: 'nickel',
      position: [x, y, PANEL_FRONT_Z + 2.8],
      scale: [across(0.2), across(0.2), height - 4],
    },
    {
      shape: 'button',
      finish: 'button',
      color: CAP_BLACK,
      position: [x, y, PANEL_FRONT_Z + height - 2.2],
      scale: [across(0.44), across(0.44), 2.2],
    },
  ];
}

/** A mark at each of these angles around a rotary selector, clockwise from straight up. */
export function detentParts(x: number, y: number, radius: number, angles: readonly number[]): HardwarePart[] {
  const distance = radius * 1.08;
  return angles.map(angle => ({
    shape: 'box',
    finish: 'steel',
    turn: -angle,
    position: [x + Math.sin(angle) * distance, y + Math.cos(angle) * distance, PANEL_FRONT_Z],
    scale: [radius * 0.055, radius * 0.16, 0.2],
  }));
}

/** Raised glass over a display, slightly proud of the panel so its edge catches light. */
function screenParts(definition: Definition): HardwarePart[] {
  return (definition.screens ?? []).map(({ x, y, width, height }) => ({
    shape: 'box',
    finish: 'glass',
    position: [x + width / 2, -y - height / 2, PANEL_FRONT_Z],
    scale: [width, height, 0.5],
  }));
}

function screwParts(definition: Definition): HardwarePart[] {
  const { screwColor: color } = definition;
  return panelScrews(definition).map(({ x, y }) => ({
    shape: 'screw',
    ...(color ? ({ finish: 'metal', color: colorValue(color) } as const) : ({ finish: 'nickel' } as const)),
    position: [x, -y, PANEL_FRONT_Z],
    scale: [5.4, 5.4, 1.9],
  }));
}

/** A screw head of the given drive, turned `angle` radians clockwise; without a drive the plain one. */
function headParts(x: number, y: number, diameter: number, color?: string, drive?: string, angle = 0): HardwarePart[] {
  const metal = color ? ({ finish: 'metal', color: colorValue(color) } as const) : ({ finish: 'nickel' } as const);
  const position = [x, y, PANEL_FRONT_Z] as const,
    top = [x, y, PANEL_FRONT_Z + 1.62] as const;
  if (!drive) return [{ shape: 'screw', ...metal, position, scale: [diameter, diameter, 1.9] }];
  return [
    { shape: 'button', ...metal, position, scale: [diameter, diameter, 1.6] },
    drive === 'hex'
      ? // Its corner upwards.
        {
          shape: 'hexDisc',
          finish: 'bore',
          position: top,
          turn: Math.PI / 2 - angle,
          scale: [diameter * 0.5, diameter * 0.5, 1],
        }
      : {
          shape: 'box',
          finish: 'bore',
          position: top,
          turn: -angle,
          scale: [diameter * 0.14, diameter * 0.78, 0.1],
        },
  ];
}

/** Screws that are only to be seen, of the size, colour and drive the definition says. */
function screwHeadParts({ screwHeads = [] }: Definition): HardwarePart[] {
  return screwHeads.flatMap(({ x, y, diameterMm, color, drive }) => headParts(x, -y, diameterMm, color, drive));
}

/** How far the front of a white key reaches down where it hangs over an edge, in widths of a key. */
const KEY_LIP = 0.85;

/** Piano keys, all of one shape and finish so that they are drawn as one. */
function keyboardParts(keyboard: Keyboard, hangs: boolean): HardwarePart[] {
  const { whiteColor = IVORY, blackColor = EBONY } = keyboard,
    { white, black } = keyRises(keyboard),
    colors = { white: colorValue(whiteColor), black: colorValue(blackColor) },
    foot = hangs ? Math.min(0, white - pitchOf(keyboard) * KEY_LIP) : 0;
  return pianoKeys(keyboard).map(key => ({
    shape: 'pianoKey',
    finish: 'button',
    color: key.black ? colors.black : colors.white,
    position: [key.x, -key.y, PANEL_FRONT_Z + (key.black ? 0 : foot)],
    scale: [key.width, key.length, key.black ? black : white - foot],
    layer: 'control',
  }));
}

/** The room a key takes, upright on the panel. */
function keyVolume(keycap: Keycap, depth: number): SiteVolume {
  const { widthMm: width, heightMm: height } = keycap;
  return { shape: 'box', width, height, depth, angleDeg: 0, cornerMm: keycapCornerMm(keycap) };
}

/** How deep below the panel the ground lies at a place on it. */
export type Ground = (x: number, y: number) => number;
const LEVEL: Ground = () => 0;

/**
 * Describes every jack and actuator on a module: where it is, what it is made of and how much room it takes. What stands
 * in a field that is sunk into the panel stands on its floor.
 */
export function describePanelHardware(
  definition: Definition,
  instance: Pick<Instance, 'values'>,
  ground: Ground = LEVEL,
): PanelHardware {
  const concentric = concentricControlRings(definition.controls);
  const sites: PanelSite[] = [];
  const parts: HardwarePart[] = [],
    caps: HardwarePart[] = [];
  /** Puts what was added since `from` that deep. */
  const sink = (from: number, depthOf: (part: HardwarePart) => number) => {
    if (ground === LEVEL) return;
    for (let index = from; index < parts.length; index += 1) {
      const part = parts[index]!,
        [x, y, z] = part.position;
      part.position = [x, y, z - depthOf(part)];
    }
  };

  for (const port of definition.ports) {
    const { xMm: x, yMm } = port,
      y = -yMm;
    const diameter = portRadius(definition, port, concentric) * 2;
    const depth = ground(x, y),
      first = parts.length;
    const site = {
      kind: 'port',
      id: port.id,
      x,
      y,
      base: PANEL_FRONT_Z - depth,
      seat: (port.socket === 'pin' ? PANEL_FRONT_Z + PIN_GRIP : JACK_SEAT) - depth,
      ...(port.socket && { socket: port.socket }),
    } as const;
    if (diameter <= 0) {
      sites.push({ ...site, volume: null });
      continue;
    }
    parts.push(...(SOCKET_PARTS[port.socket ?? ''] ?? jackParts)(x, y, diameter, port));
    sink(first, () => depth);
    sites.push({
      ...site,
      volume: {
        shape: 'round',
        width: port.socket === 'pin' ? Math.max(diameter, PIN_REACH_MM) : diameter,
        height: port.socket === 'pin' ? Math.max(diameter, PIN_REACH_MM) : diameter,
        depth: SOCKET_HEIGHTS[port.socket ?? ''] ?? NUT_HEIGHT,
      },
    });
  }

  // A socket no cable goes into is no site: it is only seen.
  for (const socket of definition.sockets ?? []) {
    const first = parts.length;
    parts.push(...(SOCKET_PARTS[socket.socket] ?? jackParts)(socket.x, -socket.y, socket.widthMm, socket));
    sink(first, () => ground(socket.x, -socket.y));
  }
  const firstControlPart = parts.length;
  const builtDiameters = new Map<string, number>();
  const controls = definition.controls.filter(isIndependentPhysicalControl);
  /** What a round control is made of: what the library says, and else black plastic. */
  const lookOf = (control: Control) => statedAppearance(control, DEFAULT_APPEARANCE);

  /** How high the ring around the inner knob of a double one stands, which carries it. */
  const ringRise = ({ id, xMm, yMm }: Control) =>
    Math.max(
      ...controls
        .filter(other => other.id !== id && other.xMm === xMm && other.yMm === yMm && concentric.has(other.id))
        .map(({ riseMm = SKIRT_HEIGHT }) => riseMm),
    );

  for (const control of controls) {
    const { xMm: x, yMm } = control,
      y = -yMm;
    const physicalType = resolveControlPhysicalType(control);
    const ring = concentric.get(control.id);
    const depth = ground(x, y),
      first = parts.length,
      base = PANEL_FRONT_Z - depth;
    const site = { kind: 'control', id: control.id, x, y, base, control, physicalType, concentric: !!ring } as const;
    const round = (diameter: number, depth: number) =>
      ({ shape: 'round', width: diameter, height: diameter, depth }) satisfies SiteVolume;
    let volume: SiteVolume | null = null;
    const slot = slotBody(definition, control, concentric);
    const diameter = slot ? 0 : roundControlRadius(definition, control) * 2;
    /** Adds hardware built bottom-to-top and returns the box it fills. */
    const slotted = (
      built: HardwarePart[],
      angleDeg: number,
      width: number,
      length: number,
      depth: number,
    ): SiteVolume => {
      parts.push(...turned(built, x, y, angleDeg));
      return { shape: 'box', width, height: length, depth, angleDeg };
    };

    if (slot) {
      if (slot.width > 0 && slot.length > 0) {
        const slide = physicalType === 'slide';
        const travel = slotTravel(control, instance);
        const marked = MARKED_CAPS[control.grip ?? ''];
        const built = marked
          ? marked(x, y, slot, travel, control.color, control.markColor)
          : (control.grip === 'ball' ? ballParts : slide ? slideParts : faderParts)(x, y, slot, travel, control.color);
        volume = slotted(
          built,
          slot.angleDeg,
          Math.max(slot.width, slot.capWidth),
          slot.length,
          slide ? 2.8 : control.grip === 'crossfader' ? CROSSFADER_HEIGHT : 4,
        );
      }
    } else if (control.kind === 'button') {
      if (control.keycap && physicalType === 'touchpad') {
        const { widthMm: width, heightMm: height, flat } = control.keycap;
        // A flat pad is all in the panel's picture.
        if (!flat)
          parts.push({
            shape: 'box',
            finish: 'touchFill',
            position: [x, y, PANEL_FRONT_Z],
            scale: [width, height, 0.02],
          });
        volume = keyVolume(control.keycap, 0.1);
      } else if (diameter > 0 && physicalType === 'touchpad') {
        parts.push(...touchpadParts(x, y, diameter));
        volume = round(diameter, 0.1);
      } else if (control.keycap) {
        const { keycap, bezel } = control,
          pad = control.grip === 'pad',
          rise = control.riseMm ?? (pad ? PAD_RISE : KEY_RISE),
          built = (pad ? padParts : keyParts)(x, y, keycap, rise, lookOf(control), bezel);
        parts.push(...built);
        if (isLevel(keycap)) caps.push(built[1]!);
        volume = keyVolume(keycap, rise);
      } else if (diameter > 0) {
        const rise = control.riseMm ?? KEY_RISE;
        parts.push(...buttonParts(x, y, diameter, rise, lookOf(control), control.bezel));
        volume = round(diameter, rise);
      }
    } else if (control.kind === 'switch' && physicalType !== 'rotary-selector') {
      const lean = leanAt(control, instance.values[control.id]) ?? -1;
      if (control.keycap) {
        const angle = travelDeg(control),
          rise = control.riseMm ?? ROCKER_RISE,
          built = turned(rockerParts(x, y, control.keycap, rise, lean, angle, lookOf(control)), x, y, angle);
        parts.push(...built);
        caps.push(built[1]!);
        // The end that is not pressed in stands above its middle.
        volume = keyVolume(control.keycap, rise + 0.6);
      } else if (diameter > 0) {
        const built = toggleParts(x, y, diameter / 2, lean, control);
        parts.push(...turned(built, x, y, travelDeg(control)));
        volume = round(diameter, control.riseMm ?? 5);
      }
    } else if (control.kind === 'touchpoint') {
      if (diameter > 0) {
        const height = diameter * TOUCH_POINT_RISE;
        parts.push({
          shape: 'ball',
          finish: 'brass',
          position: [x, y, PANEL_FRONT_Z],
          scale: [diameter, diameter, height],
        });
        volume = round(diameter, height);
      }
    } else if (control.kind === 'joystick') {
      if (diameter > 0) {
        const long = control.grip === 'stick';
        parts.push(...(long ? longStickParts : joystickParts)(x, y, diameter));
        volume = round(diameter, stickHeight(diameter, long));
      }
    } else if (control.drive) {
      if (diameter > 0) {
        const turn = pointerAt(control, instance.values[control.id]);
        parts.push(...headParts(x, y, diameter, control.color, control.drive, turn));
        volume = round(diameter, 1.9);
      }
    } else {
      if (diameter > 0) {
        const stacked = !!ring && ring.innerRadiusMm > 0;
        // A numbered dial is flat print under a smaller knob; a plain skirt is a foot the knob stands on.
        const across = control.skirt ? diameter * control.skirt.knob : diameter;
        const foot = control.skirt && !control.skirt.ink ? control.skirt : undefined;
        const footHeight = !foot ? 0 : foot.finish === 'clear' ? CLEAR_FLANGE_HEIGHT : FLANGE_HEIGHT;
        const lowerTier = (ring && !stacked ? ringRise(control) : 0) + footHeight;
        const height = control.riseMm
          ? control.riseMm - lowerTier
          : stacked
            ? SKIRT_HEIGHT
            : // A lobed knob stands taller than others of its width.
              knobHeight(across) * (control.grip === 'lobed' ? 1.25 : 1);
        const look = lookOf(control),
          turn = pointerAt(control, instance.values[control.id]),
          full = foot ? diameter : across;
        if (foot) parts.push(...flangeParts(x, y, diameter, foot, control, look, turn));
        const line = stacked
          ? { from: Math.min(0.36, ring.innerRadiusMm / (ring.outerRadiusMm * 2) + 0.02), to: 0.4 }
          : undefined;
        parts.push(...knobParts(x, y, PANEL_FRONT_Z + lowerTier, across, height, control, look, turn, line, full));
        parts.push(...detentParts(x, y, full / 2, detentAngles(control)));
        volume = round(full, lowerTier + height);
      }
    }
    sink(first, () => depth);
    if (volume?.shape === 'round' && !builtDiameters.has(control.id)) builtDiameters.set(control.id, volume.width);
    sites.push({ ...site, volume });
  }
  // The dark ground of a slot is part of the panel.
  parts.forEach((part, index) => {
    if (index < firstControlPart) part.layer = 'jack';
    else if (part.finish !== 'bore') part.layer = 'control';
  });
  const bulks: Bulk[] = [],
    { keyboard } = definition;
  if (keyboard) {
    const { y, widthMm: width, whiteMm: height } = keyboard,
      middle = { x: keyboard.x + width / 2, y: -y - height / 2 },
      depth = ground(middle.x, middle.y),
      first = parts.length;
    parts.push(...keyboardParts(keyboard, y + height > definition.panelHeightMm));
    sink(first, () => depth);
    bulks.push({
      ...middle,
      base: PANEL_FRONT_Z - depth,
      volume: { shape: 'box', width, height, depth: keyRises(keyboard).black, angleDeg: 0 },
    });
  }
  const firstFitting = parts.length;
  parts.push(...screwParts(definition), ...screwHeadParts(definition), ...screenParts(definition));
  sink(firstFitting, ({ position: [x, y] }) => ground(x, y));
  return { sites, parts, outlines: anchorOutlines(definition, builtDiameters), caps, bulks };
}
