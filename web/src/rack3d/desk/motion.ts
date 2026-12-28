/** How the things of the desk overlay move: quickly there, softly in place, and at once for who wants no motion. */

/** `value` moved towards `to` by the share that `ms` of this half-life cover; `to` itself once it is as good as there. */
export function eased(value: number, to: number, ms: number, halfLife: number, still = 0.01): number {
  const next = to + (value - to) * 0.5 ** (ms / halfLife);
  return Math.abs(next - to) < still ? to : next;
}

/** A number that is on its way somewhere. */
export function createEased(halfLife: number, still?: number) {
  let value = 0,
    to = 0;
  return {
    get value() {
      return value;
    },
    /** Where it is going, or is. */
    get aimed() {
      return to;
    },
    get there() {
      return value === to;
    },
    aim(wanted: number, moves: boolean) {
      to = wanted;
      if (!moves) value = wanted;
    },
    step(ms: number) {
      value = eased(value, to, ms, halfLife, still);
    },
  };
}
