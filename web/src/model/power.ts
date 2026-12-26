import type { Definition, Rails } from '../generated/contracts.ts';

export type Rail = keyof Rails;
export const RAILS: readonly { rail: Rail; name: string }[] = [
  { rail: 'plus12Ma', name: '+12 V' },
  { rail: 'minus12Ma', name: '−12 V' },
  { rail: 'plus5Ma', name: '+5 V' },
];
const NOTHING: Rails = { plus12Ma: 0, minus12Ma: 0, plus5Ma: 0 };

/** What a module takes on each rail. A rail that is missing is unknown; a passive module takes nothing. */
export const drawOf = ({ passive, power }: Definition): Rails => (passive ? NOTHING : (power ?? {}));
export const isKnown = (draw: Rails) => RAILS.every(({ rail }) => draw[rail] !== undefined);

/** The sum of one rail. With unknown modules in it, `ma` is only the least it can be. */
export type RailSum = { ma: number; known: number; unknown: number };

export function sumRail(draws: readonly Rails[], rail: Rail): RailSum {
  const values = draws.flatMap(draw => draw[rail] ?? []);
  return {
    ma: Math.round(values.reduce((total, ma) => total + ma, 0) * 10) / 10,
    known: values.length,
    unknown: draws.length - values.length,
  };
}

/** Current is said in whole mA, rounded up; the first rounding drops what adding fractions leaves behind. */
export const wholeMa = (ma: number) => Math.ceil(Math.round(ma * 10) / 10);

/** A sum in words, which never sounds more certain than it is. */
export const sumWords = ({ ma, known, unknown }: RailSum) =>
  !unknown ? `${wholeMa(ma)} mA` : known ? `at least ${wholeMa(ma)} mA` : 'not known';

export function drawWords(draw: Rails): string {
  if (!RAILS.some(({ rail }) => draw[rail] !== undefined)) return 'power draw not known';
  return RAILS.map(({ rail, name }) =>
    draw[rail] === undefined ? `${name} unknown` : `${wholeMa(draw[rail])} mA at ${name}`,
  ).join(', ');
}

/** The rails with only the values that are set, or nothing if none is. */
export function withRail(rails: Rails | undefined, rail: Rail, ma: number | undefined): Rails | undefined {
  const next: Rails = {};
  for (const item of RAILS) {
    const value = item.rail === rail ? ma : rails?.[item.rail];
    if (value !== undefined) next[item.rail] = value;
  }
  return Object.keys(next).length ? next : undefined;
}
