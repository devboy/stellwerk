export type Corner = readonly [x: number, y: number];

/** The corners of a path of straight runs, as the mark's cable is written. */
export function cornersOf(d: string): Corner[] {
  const corners: Corner[] = [];
  let [x, y] = [0, 0];
  for (const [, command, rest] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const values = (rest!.match(/-?(\d*\.)?\d+/g) ?? []).map(Number),
      relative = command === command!.toLowerCase(),
      kind = command!.toUpperCase(),
      taken = kind === 'H' || kind === 'V' ? 1 : 2;
    if (!'MLHV'.includes(kind)) throw new Error(`'${command}' in '${d}' is no straight run`);
    for (let at = 0; at < values.length; at += taken) {
      const [first, second] = [values[at]!, values[at + 1]!];
      if (kind !== 'V') x = first + (relative ? x : 0);
      if (kind === 'V') y = first + (relative ? y : 0);
      if (taken === 2) y = second + (relative ? y : 0);
      corners.push([x, y]);
    }
  }
  return corners;
}
