// Sets text as outlines of the app's open font (Mona Sans, OFL), so a drawing looks the same everywhere and knows how
// much room each label takes.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { path } from './svg.mjs';

const web = new URL('../../web/', import.meta.url);
const fontkit = createRequire(new URL('package.json', web))('fontkit');
const font = fontkit.openSync(fileURLToPath(new URL('src/design/fonts/StellwerkSans.woff2', web)));
const instances = new Map();

function instance(weight, width) {
  const key = `${weight}:${width}`;
  let found = instances.get(key);
  if (!found) {
    found = font.getVariation({ wght: weight, wdth: width });
    instances.set(key, found);
  }
  return found;
}

/** The narrowest and widest the font can be set. */
const WIDTHS = [75, 125];
const MICRO = /[µμ]/g;
/** How far lettering narrower than that may be squeezed before it has to shrink. */
const MOST_SQUEEZED = 0.68;

/** The line as the font sets it at this width, `track` mm between its letters. */
function measure(text, weight, width, cap, track) {
  // The font has no micro sign; it is set as a u and given its tail.
  const face = instance(weight, width),
    scale = cap / face.capHeight,
    run = face.layout(text.replace(MICRO, 'u'));
  return { run, scale, length: run.advanceWidth * scale + track * Math.max(0, run.glyphs.length - 1) };
}

/**
 * Sets the line as long as it is on the panel: by the width of the font, and where that is not enough, by the space
 * between letters, or at last by the height.
 */
function toLength(text, { weight, track }, cap, length) {
  const at = width => measure(text, weight, width, cap, cap * track);
  let [low, high] = WIDTHS;
  if (at(low).length >= length) {
    const set = measure(text, weight, low, cap, 0),
      squeeze = Math.max(MOST_SQUEEZED, Math.min(1, length / set.length));
    const height = set.length * squeeze > length ? (cap * length) / (set.length * squeeze) : cap;
    const narrow = measure(text, weight, low, height, 0);
    return { ...narrow, length: narrow.length * squeeze, width: low, cap: height, track: 0, squeeze };
  }
  if (at(high).length <= length) {
    const set = at(high),
      gaps = Math.max(1, set.run.glyphs.length - 1),
      space = Math.min(cap * 0.5, cap * track + (length - set.length) / gaps);
    return { ...measure(text, weight, high, cap, space), width: high, cap, track: space };
  }
  while (high - low > 1) {
    const middle = Math.round((low + high) / 2);
    if (at(middle).length > length) high = middle;
    else low = middle;
  }
  // The space between letters takes up what a whole step of width leaves.
  const set = at(low),
    space = cap * track + (length - set.length) / Math.max(1, set.run.glyphs.length - 1);
  return { ...measure(text, weight, low, cap, space), width: low, cap, track: space };
}

/** Narrows, then shrinks, a line that would be longer than `maxWidth`. */
function toFit(text, { weight, width, track }, cap, maxWidth) {
  for (;;) {
    const set = measure(text, weight, width, cap, cap * track);
    if (set.length <= maxWidth || cap < 1) return { ...set, width, cap, track: cap * track };
    if (width > WIDTHS[0]) width = Math.max(WIDTHS[0], width - 5);
    else cap *= Math.max(0.8, maxWidth / set.length);
  }
}

/**
 * One line of text in a style. `length` is how long it is on the panel; without it the style's width counts, within
 * `maxWidth`. `box` says where it lands when set at `x`, `y` with `y` the middle of its capitals.
 */
export function setText(text, style, { length: wanted, maxWidth = Infinity } = {}) {
  const {
    run,
    scale,
    length,
    cap: capHeight,
    track,
    width,
    squeeze = 1,
  } = wanted ? toLength(text, style, style.cap, wanted) : toFit(text, style, style.cap, maxWidth);
  // Italics lean about the middle of the capitals.
  const lean = Math.tan(((style.slant ?? 0) * Math.PI) / 180);
  const left = (x, align) => x - (align === 'start' ? 0 : align === 'end' ? length : length / 2);
  const micros = [...text].map(letter => /[µμ]/.test(letter));
  return {
    width: length,
    cap: capHeight,
    /** Signs the font lacks, which would print as nothing. */
    missing: [
      ...new Set(
        [...text].filter(letter => !/\s|[µμ]/.test(letter) && !font.hasGlyphForCodePoint(letter.codePointAt(0))),
      ),
    ],
    box: (x, y, align = 'middle') => ({
      x0: left(x, align),
      x1: left(x, align) + length,
      y0: y - capHeight / 2,
      y1: y + capHeight / 2,
    }),
    draw(x, y, fill, align = 'middle') {
      let pen = left(x, align),
        d = '';
      const baseline = y + capHeight / 2;
      // The stroke that turns a u into a micro sign: as thick as an l, down from its left stem.
      const tail = (glyph, at, base) => {
        const stem = instance(style.weight, width ?? style.width).layout('l').glyphs[0].bbox,
          thick = (stem.maxX - stem.minX) * scale * squeeze;
        const from = at + glyph.bbox.minX * scale * squeeze,
          deep = capHeight * 0.34;
        return `M${from} ${base - capHeight * 0.3}h${thick}V${base + deep}h${-thick}Z`;
      };
      run.glyphs.forEach((glyph, index) => {
        const { xOffset = 0, yOffset = 0, xAdvance } = run.positions[index];
        d += glyph.path
          .transform(
            scale * squeeze,
            0,
            lean * scale,
            -scale,
            pen + xOffset * scale * squeeze - (lean * capHeight) / 2,
            baseline - yOffset * scale,
          )
          .toSVG();
        if (micros[index]) d += tail(glyph, pen, baseline);
        pen += xAdvance * scale * squeeze + track;
      });
      return path(d, { fill });
    },
  };
}
