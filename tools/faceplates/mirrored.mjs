// The back of a device as it is folded up for someone in front of it: every mark where a mirror shows it, its words the
// right way round. So a back is described once, as seen from behind.
const ALIGN = { start: 'end', end: 'start' };
const SIDE = { left: 'right', right: 'left' };

/** A spot or an offset from a part, on the other side. */
const spot = (at, width) =>
  !Array.isArray(at)
    ? at
    : typeof at[0] === 'number'
      ? [width - at[0], ...at.slice(1)]
      : [spot(at[0], width), -at[1], at[2]];

const MARKS = {
  at: spot,
  ring: spot,
  arc: spot,
  dial: spot,
  dot: spot,
  line: (points, width) => points.map(at => spot(at, width)),
  curve: (points, width) => points.map(at => spot(at, width)),
  shape: (points, width) => points.map(at => spot(at, width)),
  box: ([x, y, w, h], width) => [width - x - w, y, w, h],
  align: value => ALIGN[value] ?? value,
  side: value => SIDE[value] ?? value,
  rotate: degrees => -degrees,
};

const mark = (entry, width) => {
  if (!entry) return entry;
  const put = Object.fromEntries(
    Object.entries(entry).map(([key, value]) => [key, MARKS[key] ? MARKS[key](value, width) : value]),
  );
  // What is printed upside down, to be read over the edge, is read from the other side now. It runs on the same way.
  return Math.abs(entry.rotate ?? 0) > 90 ? { ...put, rotate: put.rotate + 180, align: entry.align } : put;
};

/** The description of a back turned into that of the back folded up, `width` millimetres wide. */
export const mirrored = ({ title, sign, print = [], leds = [], parts = [], ...rest }, width) => ({
  ...rest,
  title: mark(title, width),
  sign: mark(sign, width),
  print: print.map(entry => mark(entry, width)),
  leds: leds.map(led => ({ ...led, x: width - led.x })),
  parts: parts.map(rule => (SIDE[rule.at] ? { ...rule, at: SIDE[rule.at] } : rule)),
});
