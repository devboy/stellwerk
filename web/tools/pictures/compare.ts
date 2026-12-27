/** How much of one picture is not in the other. */

export type Pixels = { data: Uint8Array; width: number; height: number };

/** A channel may be this far off: the rounding of a blend, not a change anyone sees. */
const CHANNEL = 12;

/**
 * The pixels of `after` that no pixel of `before` within one step of the same place matches, and the other way round, so
 * that an edge drawn a pixel elsewhere by antialiasing does not count; nor does a speck with no other beside it, which
 * is the graphics card rounding, where a changed line or shape marks neighbours. Pictures of other sizes differ
 * altogether.
 */
export function differing(before: Pixels, after: Pixels): { share: number; marked: Uint8Array } {
  const { width, height } = after,
    marked = new Uint8Array(width * height);
  if (before.width !== width || before.height !== height) return { share: 1, marked: marked.fill(1) };
  const channels = before.data.length / (width * height);
  const near = (one: Uint8Array, other: Uint8Array, x: number, y: number) => {
    const at = (y * width + x) * channels;
    for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++)
      for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column++) {
        const from = (row * width + column) * channels;
        let same = true;
        for (let channel = 0; same && channel < channels; channel++)
          same = Math.abs(one[at + channel]! - other[from + channel]!) <= CHANNEL;
        if (same) return true;
      }
    return false;
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * channels;
      // Most pixels are exactly as they were.
      let equal = true;
      for (let channel = 0; equal && channel < channels; channel++)
        equal = before.data[at + channel] === after.data[at + channel];
      if (equal || (near(after.data, before.data, x, y) && near(before.data, after.data, x, y))) continue;
      marked[y * width + x] = 1;
    }
  const found = [...marked.keys()].filter(at => marked[at]);
  const alone = found.filter(at => {
    const x = at % width;
    return ![-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1].some(
      step => marked[at + step] && Math.abs(((at + step) % width) - x) <= 1,
    );
  });
  for (const at of alone) marked[at] = 0;
  return { share: (found.length - alone.length) / (width * height), marked };
}
