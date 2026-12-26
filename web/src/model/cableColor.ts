/** The colours a cable comes in; the first nine are taken with their number, the tenth with 0. */
export const PALETTE = [
  '#75e1ba',
  '#fd985f',
  '#83bbff',
  '#e7bb68',
  '#c6a3fb',
  '#fa82a2',
  '#7fd8e8',
  '#e5484d',
  '#f2eee2',
  '#2b2c30',
];

/** The key that takes the colour at this place in the palette. */
export const colorKey = (index: number) => String((index + 1) % 10);

const HUES: readonly [until: number, name: string][] = [
  [14, 'red'],
  [34, 'orange'],
  [66, 'yellow'],
  [165, 'green'],
  [192, 'turquoise'],
  [245, 'blue'],
  [290, 'purple'],
  [350, 'pink'],
  [361, 'red'],
];

/** What to call a cable colour on paper, where it may be printed in grey. */
export function colorName(color: string | undefined): string {
  const digits = /^#([0-9a-f]{6})$/i.exec(color ?? '')?.[1];
  if (!digits) return '';
  const [red, green, blue] = [0, 2, 4].map(at => parseInt(digits.slice(at, at + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const high = Math.max(red, green, blue),
    low = Math.min(red, green, blue),
    spread = high - low;
  if (spread < 0.08) return high > 0.85 ? 'white' : high < 0.2 ? 'black' : 'grey';
  const hue =
    (60 *
      (high === red
        ? (green - blue) / spread + 6
        : high === green
          ? (blue - red) / spread + 2
          : (red - green) / spread + 4)) %
    360;
  return HUES.find(([until]) => hue < until)![1];
}

/** Whether a colour is so dark or so light that it is lost on a ground of the same kind, one mixed oneself too. */
export function toneOf(color: string | undefined): 'dark' | 'light' | undefined {
  const digits = /^#([0-9a-f]{6})$/i.exec(color ?? '')?.[1];
  if (!digits) return undefined;
  const [red, green, blue] = [0, 2, 4].map(at => parseInt(digits.slice(at, at + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const lightness = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return lightness < 0.3 ? 'dark' : lightness > 0.85 ? 'light' : undefined;
}

/** For a dark cable or dot on a dark ground, `--rim` is the colour of a fine edge around it. */
export const rimStyle = (color: string | undefined): object => (toneOf(color) === 'dark' ? { '--rim': '#8d9298' } : {});
