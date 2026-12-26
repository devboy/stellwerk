// The letters the font cannot set by itself. Each names what the layout sets in its place, with which features of the
// font, and, where that is not yet the sign, draws the path for it into the room the layout gave it: `left` its leaning
// left edge, `base` the baseline, `width` by `cap` its size, `stroke` the thickness of the lettering's stems.

/**
 * A sign of closed shapes on a grid of the room's width and the capital's height, `t` being the stroke. Outer shapes run
 * clockwise, holes the other way; a step `['C', …]` is a curve. It leans with the lettering.
 */
const outlined =
  shapes =>
  ({ left, base, width, cap, stroke, lean }) => {
    const spot = ([x, y]) => `${left + x - lean * y} ${base + y}`;
    return shapes(width, cap, stroke)
      .map(shape => {
        const steps = shape.map((step, index) => {
          if (step[0] !== 'C') return `${index ? 'L' : 'M'}${spot(step)}`;
          const [, ...bend] = step;
          return `C${spot(bend.slice(0, 2))} ${spot(bend.slice(2, 4))} ${spot(bend.slice(4))}`;
        });
        return `${steps.join('')}Z`;
      })
      .join('');
  };

/** A u with a tail down from its left stem, which starts `inset` right of the pen. */
const micro = {
  stand: 'u',
  keepsLetter: true,
  draw: ({ pen, inset, base, cap, stroke }) =>
    `M${pen + inset} ${base - cap * 0.3}h${stroke}V${base + cap * 0.34}h${-stroke}Z`,
};

export const SIGNS = {
  µ: micro,
  μ: micro,
  '♭': {
    stand: 'b',
    draw: outlined((w, h, t) => [
      [
        [w * 0.15, -h * 1.05],
        [w * 0.15 + t, -h * 1.05],
        [w * 0.15 + t, 0],
        [w * 0.15, 0],
      ],
      [
        [w * 0.15 + t, -h * 0.5],
        ['C', w * 0.55, -h * 0.75, w * 0.98, -h * 0.62, w * 0.88, -h * 0.4],
        ['C', w * 0.8, -h * 0.22, w * 0.45, -h * 0.08, w * 0.15, 0],
        [w * 0.15 + t, -h * 0.17],
        ['C', w * 0.5, -h * 0.25, w * 0.62, -h * 0.34, w * 0.62, -h * 0.4],
        ['C', w * 0.62, -h * 0.48, w * 0.45, -h * 0.47, w * 0.15 + t, -h * 0.34],
      ],
    ]),
  },
  '♯': {
    stand: '#',
    draw: outlined((w, h, t) => [
      ...[0.3, 0.64].map(at => [
        [w * at, -h * 1.05],
        [w * at + t * 0.7, -h * 1.05],
        [w * at + t * 0.7, h * 0.08],
        [w * at, h * 0.08],
      ]),
      ...[0.62, 0.24].map(at => [
        [w * 0.08, -h * at - t * 0.5],
        [w * 0.92, -h * at - t * 1.1],
        [w * 0.92, -h * at + t * 0.1],
        [w * 0.08, -h * at + t * 0.7],
      ]),
    ]),
  },
  Δ: {
    stand: 'A',
    draw: outlined((w, h, t) => [
      [
        [w * 0.5, -h],
        [w * 0.97, 0],
        [w * 0.03, 0],
      ],
      [
        [w * 0.5, -h + t * 1.7],
        [w * 0.03 + t * 1.2, -t * 0.65],
        [w * 0.97 - t * 1.2, -t * 0.65],
      ],
    ]),
  },
  // Subscript digits are the font's own lower figures.
  ...Object.fromEntries([...'₀₁₂₃₄₅₆₇₈₉'].map((letter, digit) => [letter, { stand: `${digit}`, features: ['subs'] }])),
};
