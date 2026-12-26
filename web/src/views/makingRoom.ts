/** Whether two sets of measures are the same, up to what rounding leaves. */
export const sameMeasures = <Measures extends object>(a: Measures, b: Measures) =>
  Object.entries(a).every(([key, value]) => {
    const other = b[key as keyof Measures] as number;
    return Math.abs(value - other) <= 1e-3 * Math.max(1, Math.abs(value));
  });

/**
 * Moves a view the user has chosen out of the way of what comes to lie over the picture. While nobody has moved it
 * since, it goes back to exactly where it was once that is gone again.
 */
export function createRoomMaker<View, Free extends object>(
  move: (view: View, from: Free, to: Free) => View,
  sameView: (a: View, b: View) => boolean,
) {
  let made: { from: View; was: Free; to: View } | null = null;
  return (view: View, was: Free, now: Free): View => {
    if (made && sameView(made.to, view)) ({ from: view, was } = made);
    if (sameMeasures(was, now)) {
      made = null;
      return view;
    }
    const to = move(view, was, now);
    made = { from: view, was, to };
    return to;
  };
}
