/**
 * The sockets that are a flat figure, for the drawing and the 3D view alike. Every length is a share of the socket's
 * width, which is its diameter; a socket lies on its long side unless turned.
 */
export type FlatSocket = {
  /** A metal shell, its lower corners cut off; a square or oval body; or the door of an optical socket. */
  outline: 'shell' | 'box' | 'oval' | 'optical';
  height: number;
  /** The width of a shell's lower edge. */
  lower?: number;
  hole: readonly [across: number, along: number];
  /** The two upper corners cut off the hole, or off an optical socket's door, as a share of that one's width. */
  cut?: number;
  /** The tongue or door: its size, and how far it sits below the middle. */
  tongue: readonly [across: number, along: number, down: number];
  /** Of the tongue, where a part gives none. */
  color: string;
  /** Of the body, where it is not bare metal. */
  body?: string;
};

const PALE = '#d9d9d4',
  DARK = '#3a3d40';

/** How thick the metal of a shell is, which its hole keeps clear on every side. */
export const SHELL_WALL = 0.05;

const shell = (height: number, lower: number, tongue: FlatSocket['tongue'], color: string): FlatSocket => ({
  outline: 'shell',
  height,
  lower,
  hole: [1 - 2 * SHELL_WALL, height - 2 * SHELL_WALL],
  tongue,
  color,
});

export const FLAT_SOCKETS: Readonly<Record<string, FlatSocket>> = {
  'usb-a': shell(0.42, 1, [0.76, 0.1, 0.04], PALE),
  'usb-b': { outline: 'box', height: 0.88, hole: [0.72, 0.66], cut: 0.18, tongue: [0.432, 0.264, 0], color: PALE },
  'usb-c': { outline: 'oval', height: 0.36, hole: [0.9, 0.27], tongue: [0.66, 0.08, 0], color: DARK },
  'usb-mini': shell(0.46, 0.76, [0.5, 0.1, 0], DARK),
  'usb-micro': shell(0.36, 0.72, [0.68, 0.07, -0.03], DARK),
  hdmi: shell(0.36, 0.72, [0.68, 0.07, -0.02], '#5e5438'),
  // The same outline as full size, for the plug of its own.
  'hdmi-mini': shell(0.36, 0.72, [0.68, 0.07, -0.02], '#5e5438'),
  toslink: {
    outline: 'optical',
    height: 1,
    hole: [0.66, 0.66],
    cut: 0.16,
    tongue: [0.5, 0.5, 0],
    color: '#1d1f22',
    body: '#141518',
  },
};

/** Where the three contacts of an XLR socket sit, at clock angles from its key; a combined one has its own places. */
export const XLR_CONTACTS = { xlr: [60, 180, 300], combo: [90, 180, 270] } as const;

/** Half the width and height a socket covers lying or turned; one as high as wide covers its width either way. */
export function socketReach({ d, socket = '', turn = 0 }: { d: number; socket?: string; turn?: number }) {
  const height = FLAT_SOCKETS[socket]?.height ?? 1;
  if (height === 1) return [d / 2, d / 2] as const;
  const [across, along] = [d / 2, (d * height) / 2],
    angle = (turn * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle)),
    sin = Math.abs(Math.sin(angle));
  return [across * cos + along * sin, across * sin + along * cos] as const;
}
