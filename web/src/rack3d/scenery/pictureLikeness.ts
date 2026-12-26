/** Tells whether two files show the same picture, however large and however stored, so that it hangs only once. */

type Pixels = { width: number; height: number; data: Uint8Array };
export type Likeness = { shape: number; cells: number[] };

const GRID = 12;
/** How far grey cells may be apart on average, of 255, and proportions, as a part, for the same picture. */
const SAME = { grey: 12, shape: 0.04 };

/** The grey of a coarse grid over the picture. */
export function likeness({ width, height, data }: Pixels): Likeness {
  const sums = new Array<number>(GRID * GRID).fill(0),
    counts = new Array<number>(GRID * GRID).fill(0),
    step = Math.max(1, Math.floor(Math.min(width, height) / (GRID * 8)));
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width; x += step) {
      const at = (y * width + x) * 4,
        cell = Math.floor((y * GRID) / height) * GRID + Math.floor((x * GRID) / width);
      sums[cell]! += data[at]! * 0.3 + data[at + 1]! * 0.6 + data[at + 2]! * 0.1;
      counts[cell]! += 1;
    }
  return { shape: width / height, cells: sums.map((sum, cell) => sum / Math.max(1, counts[cell]!)) };
}

export const samePicture = (one: Likeness, other: Likeness) =>
  Math.abs(one.shape / other.shape - 1) <= SAME.shape &&
  one.cells.reduce((sum, cell, index) => sum + Math.abs(cell - other.cells[index]!), 0) / one.cells.length <= SAME.grey;
