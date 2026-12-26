import type { Definition } from '../generated/contracts.ts';
import { labelWidthMm, layoutAnchorLabels } from '../rack2d/labelLayout.ts';
import { wrapWords } from '../rack2d/plainText.ts';
import { distinctLabels } from '../model/jackName.ts';
import { HP_MM } from '../generated/contracts.ts';

/** What stands on the grey panel of a module that is not in the library. The views only draw it. */
export type BlankFace = {
  /** Reads from bottom to top, on a panel too narrow for a line across. */
  upright: boolean;
  /** The middle of the words, in panel millimetres. */
  xMm: number;
  yMm: number;
  /** Each centred on its own baseline, which lies `offsetMm` below the middle as the words are read. */
  lines: { text: string; sizeMm: number; offsetMm: number }[];
};

export const BLANK_PANEL = { fill: '#5b5f62', words: '#f4f3ee' } as const;

const EDGE_MM = 2;
/** Kept clear at the ends for the screws. */
const END_MM = 9;
/** What a jack takes up around its middle, with its name above. */
const JACK_MM = { above: 10, below: 6, beside: 6 };
/** The least room for words across the panel, and for words reading upwards. */
const ACROSS = { width: 24, height: 20 },
  UPRIGHT = { width: 8, height: 50 };
const NAME_MM = 3.2,
  JACK_HALF_MM = 4;
const LEADING = 1.25;

type Room = { x: number; y: number; width: number; height: number };

/** The stretches between what is taken along one side. */
function gaps(taken: readonly [from: number, to: number][], from: number, to: number): [number, number][] {
  const free: [number, number][] = [];
  let end = from;
  for (const [start, stop] of [...taken].sort(([a], [b]) => a - b)) {
    if (start > end) free.push([end, Math.min(start, to)]);
    end = Math.max(end, stop);
  }
  if (to > end) free.push([end, to]);
  return free;
}

/** Where the words fit among the jacks: across the panel if there is room, else upwards beside them. */
function roomFor({ ports, hp, panelHeightMm }: Definition): { room: Room; upright: boolean } {
  const width = hp * HP_MM,
    height = panelHeightMm - 2 * END_MM;
  const bands = gaps(
    ports.map(({ yMm }) => [yMm - JACK_MM.above, yMm + JACK_MM.below]),
    END_MM,
    panelHeightMm - END_MM,
  ).map(([from, to]): Room => ({ x: 0, y: from, width, height: to - from }));
  const columns = gaps(
    ports.map(({ xMm }) => [xMm - JACK_MM.beside, xMm + JACK_MM.beside]),
    0,
    width,
  ).map(([from, to]): Room => ({ x: from, y: END_MM, width: to - from, height }));
  const largest = (least: { width: number; height: number }) =>
    [...bands, ...columns]
      .filter(room => room.width >= least.width && room.height >= least.height)
      .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const across = largest(ACROSS);
  if (across) return { room: across, upright: false };
  // With jacks everywhere the words run over them.
  return { room: largest(UPRIGHT) ?? { x: 0, y: END_MM, width, height }, upright: true };
}

export function blankFace(
  definition: Definition,
  note = definition.imported ? 'Not in the library yet' : 'Not in your library',
): BlankFace {
  const { model, manufacturer, hp } = definition,
    { room, upright } = roomFor(definition);
  const along = (upright ? room.height : room.width) - 2 * EDGE_MM;
  const parts = upright
    ? [
        { text: `${model}, ${manufacturer}, ${hp} HP`, sizeMm: 3.4 },
        { text: note, sizeMm: 3 },
      ]
    : [
        { text: model, sizeMm: 5 },
        { text: `${manufacturer}, ${hp} HP`, sizeMm: 3.4 },
        { text: note, sizeMm: 3.4 },
      ];
  const wrapped = parts.flatMap(({ text, sizeMm }) =>
    wrapWords(text, along, line => labelWidthMm(line, sizeMm)).map(line => ({ text: line, sizeMm })),
  );
  const height = wrapped.reduce((sum, { sizeMm }) => sum + sizeMm * LEADING, 0);
  let under = -height / 2;
  const lines = wrapped.map(line => {
    under += line.sizeMm * LEADING;
    return { ...line, offsetMm: under - line.sizeMm * 0.3 };
  });
  return { upright, xMm: room.x + room.width / 2, yMm: room.y + room.height / 2, lines };
}

/** The names of the jacks, where there is room for them. `at` are the places of the jacks as the panel is seen. */
export function blankNames(
  { ports, hp, panelHeightMm }: Definition,
  at: readonly { xMm: number; yMm: number }[],
): { text: string; x: number; y: number; anchor: 'start' | 'middle' | 'end'; sizeMm: number }[] {
  const names = distinctLabels(ports.map(({ label }) => label));
  const placed = layoutAnchorLabels(
    at.map(({ xMm, yMm }, index) => ({
      label: names[index]!,
      xMm,
      yMm,
      halfWidthMm: JACK_HALF_MM,
      halfHeightMm: JACK_HALF_MM,
    })),
    hp * HP_MM,
    panelHeightMm,
    NAME_MM,
  );
  return placed.flatMap((place, index) =>
    place ? [{ text: names[index]!, x: place.x, y: place.y, anchor: place.textAnchor, sizeMm: NAME_MM }] : [],
  );
}
