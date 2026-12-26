const HUES: readonly [until: number, name: string][] = [
  [14, 'red'],
  [40, 'orange'],
  [66, 'yellow'],
  [165, 'green'],
  [192, 'turquoise'],
  [245, 'blue'],
  [290, 'purple'],
  [342, 'pink'],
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
