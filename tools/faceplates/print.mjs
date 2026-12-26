// The printed layer: labels, the lines and frames that explain what belongs together, and dials around controls.
import { socketReach } from '../../web/src/hardware/socketShapes.ts';
import { drawSocket } from './sockets.mjs';
import { fill, captures, reach } from './model.mjs';
import { icon } from './icons.mjs';
import { flecks } from './material.mjs';
import { LABEL_GAP, STROKE } from './style.mjs';
import { arc, around, circle, closed, group, path, rect, rounded } from './svg.mjs';
import { setText } from './type.mjs';

const DASHES = { dashed: '1.3 1', dotted: '0.05 0.95' };
const EDGES = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
const SIDES = { above: 'top', below: 'bottom', left: 'left', right: 'right' };

/**
 * Repeats the marks of an `each` block once for every part it matches, with `*` filled in. `"@"` stands for the matched
 * part itself.
 */
function expand(marks, plate) {
  return marks.flatMap(mark =>
    !mark.each
      ? [mark]
      : plate.parts.flatMap(part => {
          const found = [mark.each].flat().reduce((hit, pattern) => hit ?? captures(pattern, part), null);
          return found ? expand(onto(fill(mark.marks, found), part), plate) : [];
        }),
  );
}

/** Puts the part where a template says `"@"`. */
function onto(template, part) {
  if (template === '@') return part;
  if (Array.isArray(template)) return template.map(item => onto(item, part));
  if (template && typeof template === 'object')
    return Object.fromEntries(Object.entries(template).map(([key, value]) => [key, onto(value, part)]));
  return template;
}

function edge(part, side) {
  const [halfWidth, halfHeight] = reach(part),
    [dx, dy] = EDGES[side];
  return [part.x + dx * halfWidth, part.y + dy * halfHeight];
}

/** The part of this id; where a jack and a control share one, the control. */
function partNamed(plate, name) {
  if (typeof name === 'object') return name;
  const part = plate.byId.get(name);
  if (!part) throw new Error(`${plate.id}: no part named ${name}`);
  return part;
}

/**
 * A spot on the panel: `[x, y]`, a part (`"id"`, `"id.top"`), an offset from one (`["id", dx, dy]`), or one coordinate
 * from each of two (`{ "x": "a", "y": "b" }`).
 */
export function point(plate, at) {
  if (at.shape) return [at.x, at.y];
  if (typeof at === 'string') {
    const dot = at.lastIndexOf('.'),
      side = at.slice(dot + 1);
    if (dot > 0 && EDGES[side]) return edge(partNamed(plate, at.slice(0, dot)), side);
    const part = partNamed(plate, at);
    return [part.x, part.y];
  }
  if (Array.isArray(at)) {
    if (typeof at[0] === 'number') return at;
    const [x, y] = point(plate, at[0]);
    return [x + at[1], y + at[2]];
  }
  const coordinate = (value, index) => (typeof value === 'number' ? value : point(plate, value)[index]);
  return [coordinate(at.x, 0) + (at.dx ?? 0), coordinate(at.y, 1) + (at.dy ?? 0)];
}

/** Text at a spot, or beside the part it names; `badge` sets it on a shape of its own. */
function label(plate, mark, out) {
  const base = plate.type[mark.style ?? 'label'],
    lines = [mark.text].flat();
  const style = {
    ...base,
    ...Object.fromEntries(
      ['cap', 'weight', 'width', 'track', 'slant'].flatMap(key => (mark[key] === undefined ? [] : [[key, mark[key]]])),
    ),
  };
  const set = lines.map((text, index) =>
    setText(text, style, { length: [mark.length].flat()[index] ?? undefined, maxWidth: mark.maxWidth }),
  );
  const cap = Math.max(...set.map(line => line.cap)),
    step = cap * (mark.leading ?? 1.5),
    tall = cap + step * (set.length - 1);
  let align = mark.align ?? 'middle',
    x,
    y;
  if (mark.side) {
    const [ex, ey] = edge(partNamed(plate, mark.at), SIDES[mark.side]),
      gap = mark.gap ?? LABEL_GAP;
    x = ex + (mark.side === 'left' ? -gap : mark.side === 'right' ? gap : 0);
    y =
      mark.side === 'above'
        ? ey - gap - tall + cap / 2
        : mark.side === 'below'
          ? ey + gap + cap / 2
          : ey - tall / 2 + cap / 2;
    if (mark.side === 'left') align = 'end';
    if (mark.side === 'right') align = 'start';
  } else [x, y] = point(plate, mark.at);
  x += mark.dx ?? 0;
  y += mark.dy ?? 0;
  // A sign in front of the text counts as part of it.
  const sign = mark.lead ? cap * 0.9 : 0,
    room = mark.lead ? sign + cap * 0.2 : 0;
  x += align === 'start' ? room : align === 'end' ? 0 : room / 2;

  const boxes = set.map((line, index) => line.box(x, y + index * step, align));
  const whole = {
    x0: Math.min(...boxes.map(b => b.x0)),
    x1: Math.max(...boxes.map(b => b.x1)),
    y0: boxes[0].y0,
    y1: boxes.at(-1).y1,
  };
  const from = out.svg.length;
  if (mark.lead) {
    const left = boxes[0].x0 - room;
    out.svg.push(icon(mark.lead, [left + sign / 2, y], { size: sign, color: mark.color ?? plate.panel.ink }));
    whole.x0 = Math.min(whole.x0, left);
  }
  if (mark.badge) {
    const { fill: ground, pad = 0.8, shape = 'pill', radius } = mark.badge;
    const width = Math.max(mark.badge.width ?? 0, whole.x1 - whole.x0 + pad * 2.4),
      height = mark.badge.height ?? whole.y1 - whole.y0 + pad * 2;
    const cx = (whole.x0 + whole.x1) / 2,
      cy = (whole.y0 + whole.y1) / 2;
    if (shape === 'circle') {
      const r = mark.badge.r ?? Math.max(width, height) / 2;
      out.svg.push(circle(cx, cy, r, { fill: ground }));
      whole.x0 = cx - r;
      whole.x1 = cx + r;
      whole.y0 = cy - r;
      whole.y1 = cy + r;
    } else {
      out.svg.push(
        rect(cx - width / 2, cy - height / 2, width, height, {
          rx: radius ?? (shape === 'pill' ? height / 2 : 0.5),
          fill: ground,
        }),
      );
      whole.x0 = cx - width / 2;
      whole.x1 = cx + width / 2;
      whole.y0 = cy - height / 2;
      whole.y1 = cy + height / 2;
    }
  }
  set.forEach((line, index) => out.svg.push(line.draw(x, y + index * step, mark.color ?? plate.panel.ink, align)));
  const said = { text: lines.join(' '), badge: !!mark.badge, missing: set.flatMap(line => line.missing) };
  if (!mark.rotate) {
    out.texts.push({ ...whole, ...said });
    return;
  }
  out.svg.push(group(out.svg.splice(from), { transform: `rotate(${mark.rotate} ${x} ${y})` }));
  out.texts.push(...turnedBoxes(whole, [x, y], mark.rotate).map(box => ({ ...box, ...said, of: said })));
}

/** The room a turned line of text takes, as a row of upright boxes, so that a slanted one doesn't claim its whole square. */
function turnedBoxes({ x0, x1, y0, y1 }, [px, py], degrees) {
  const angle = (degrees * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const turn = (x, y) => [px + (x - px) * cos - (y - py) * sin, py + (x - px) * sin + (y - py) * cos];
  const slices = Math.max(1, Math.ceil((x1 - x0) / (y1 - y0))),
    step = (x1 - x0) / slices;
  return Array.from({ length: slices }, (_, index) => {
    const corners = [x0 + index * step, x0 + (index + 1) * step].flatMap(x => [turn(x, y0), turn(x, y1)]);
    const xs = corners.map(corner => corner[0]),
      ys = corners.map(corner => corner[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
}

function stroke(plate, mark, weight = 'rule') {
  return {
    fill: 'none',
    stroke: mark.color ?? plate.panel.ink,
    'stroke-width': STROKE[mark.weight ?? weight] ?? mark.weight,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'stroke-dasharray': DASHES[mark.dash],
    'stroke-opacity': mark.opacity,
  };
}

const open = mark => mark.headStyle === 'open';

/** The length of an arrow head; an open one is smaller, and on a small arc either follows the radius. */
const headSize = mark => {
  const size = mark.head ?? (open(mark) ? 1.2 : 2);
  return mark.arc === undefined ? size : Math.min(size, mark.r * (open(mark) ? 0.7 : 1.1));
};

/** The head of an arrow that runs from `from` to `to`: filled, or with `headStyle: "open"` two strokes to the very end. */
function head(plate, mark, from, to) {
  const size = headSize(mark),
    angle = (Math.atan2(to[0] - from[0], from[1] - to[1]) * 180) / Math.PI;
  if (!open(mark))
    return icon('up', around(to, -size * 0.4, angle), { size, color: mark.color ?? plate.panel.ink, rotate: angle });
  // On a short line the barbs stay well inside it.
  const barb = Math.min(size, Math.hypot(to[0] - from[0], to[1] - from[1]) * (mark.arc === undefined ? 0.6 : Infinity));
  const [left, right] = [140, -140].map(turned => around(to, barb, angle + turned));
  return path(`M${left.join(' ')}L${to.join(' ')}L${right.join(' ')}`, {
    ...stroke(plate, mark),
    'stroke-dasharray': undefined,
  });
}

const DRAW = {
  text: label,
  line(plate, mark, out) {
    const points = mark.line.map(at => point(plate, at));
    out.svg.push(path(rounded(points, mark.radius), stroke(plate, mark)));
    if (mark.arrow === 'end' || mark.arrow === 'both') out.svg.push(head(plate, mark, points.at(-2), points.at(-1)));
    if (mark.arrow === 'start' || mark.arrow === 'both') out.svg.push(head(plate, mark, points[1], points[0]));
    points.slice(1).forEach((to, index) => out.lines.push([points[index], to]));
  },
  curve(plate, mark, out) {
    const [from, ...controls] = mark.curve.map(at => point(plate, at));
    out.svg.push(path(`M${from.join(' ')}C${controls.map(spot => spot.join(' ')).join(' ')}`, stroke(plate, mark)));
    if (mark.arrow) out.svg.push(head(plate, mark, controls.at(-2), controls.at(-1)));
    if (mark.arrow === 'both') out.svg.push(head(plate, mark, controls[0], from));
  },
  /** A filled area with its own outline. Lettering may lie on it, so it is neither a frame nor a line. */
  shape(plate, mark, out) {
    const outline = closed(
      mark.shape.map(at => point(plate, at)),
      mark.radius,
    );
    out.svg.push(
      path(outline, {
        fill: mark.fill ?? plate.panel.ink,
        'fill-opacity': mark.opacity,
        ...(mark.color
          ? {
              stroke: mark.color,
              'stroke-width': STROKE[mark.weight ?? 'rule'] ?? mark.weight,
              'stroke-linejoin': 'round',
            }
          : {}),
      }),
    );
    if (mark.speckle) speckled(mark, out, fill => path(outline, { fill }));
  },
  box(plate, mark, out) {
    boxed(plate, mark, mark.box, out);
  },
  around(plate, mark, out) {
    const corners = mark.around.flatMap(name => {
      const part = partNamed(plate, name),
        [halfWidth, halfHeight] = reach(part);
      return [
        [part.x - halfWidth, part.y - halfHeight],
        [part.x + halfWidth, part.y + halfHeight],
      ];
    });
    const padX = mark.padX ?? mark.pad ?? 1.2,
      xs = corners.map(c => c[0]),
      ys = corners.map(c => c[1]);
    const top = Math.min(...ys) - (mark.padTop ?? mark.pad ?? 1.2),
      bottom = Math.max(...ys) + (mark.padBottom ?? mark.pad ?? 1.2);
    boxed(plate, mark, [Math.min(...xs) - padX, top, Math.max(...xs) - Math.min(...xs) + padX * 2, bottom - top], out);
  },
  ring(plate, mark, out) {
    const [x, y] = point(plate, mark.ring);
    out.svg.push(circle(x, y, mark.r, mark.fill ? { fill: mark.fill } : stroke(plate, mark)));
    if (!mark.free) out.frames.push({ x, y, r: mark.r });
  },
  /** An arc around a control, from one clock angle to another, with dots on its ends. */
  arc(plate, mark, out) {
    const centre = point(plate, mark.arc),
      { from = -140, to = 140 } = mark;
    out.svg.push(path(arc(centre, mark.r, from, to), stroke(plate, mark)));
    // An arrow points on past the end it sits on.
    // A head shortened to fit sits astride the end and lies along the circle; a full one stops at it.
    // An open head ends on the end itself, along the circle there.
    const size = headSize(mark),
      small = !open(mark) && size < (mark.head ?? 2),
      half = ((size / 2 / mark.r) * 180) / Math.PI;
    for (const [ends, angle, onward] of [
      [['start', 'from', 'both'], from, -1],
      [['end', 'to', 'both'], to, 1],
    ]) {
      if (!ends.includes(mark.arrow)) continue;
      const turn = onward * Math.sign(to - from),
        tail = angle - turn * (small ? half : open(mark) ? 2 : 8),
        tip = small ? angle + turn * half : angle;
      out.svg.push(head(plate, mark, around(centre, mark.r, tail), around(centre, mark.r, tip)));
    }
    if (mark.dots)
      for (const angle of [from, to])
        out.svg.push(circle(...around(centre, mark.r, angle), mark.dots, { fill: mark.color ?? plate.panel.ink }));
  },
  /** A dial: evenly spaced ticks around a control, optionally numbered. */
  dial(plate, mark, out) {
    const centre = point(plate, mark.dial),
      { from = -140, to = 140, count = 11, length = 1.4, every, numbers } = mark;
    for (let index = 0; index < count; index += 1) {
      const angle = from + ((to - from) * index) / (count - 1),
        long = every && index % every === 0 ? 1.7 : 1;
      const tick = [around(centre, mark.r, angle), around(centre, mark.r + length * long, angle)];
      out.svg.push(path(`M${tick[0].join(' ')}L${tick[1].join(' ')}`, stroke(plate, mark, 'hair')));
      if (length) out.lines.push(tick);
    }
    numbers?.forEach((value, index) => {
      const angle = from + ((to - from) * index) / (numbers.length - 1);
      label(
        plate,
        {
          text: value,
          at: around(centre, mark.r + length + (mark.numberGap ?? 1.7), angle),
          style: 'small',
          cap: mark.cap,
          color: mark.color,
        },
        out,
      );
    });
  },
  /** The scale beside a fader, one side of its slot. */
  scale(plate, mark, out) {
    const part = partNamed(plate, mark.scale),
      { count = 11, offset = 3, length = 2.6, every = 2, numbers } = mark;
    const direction = mark.side === 'left' ? -1 : 1,
      travel = part.slot.length - part.slot.capLength;
    for (let index = 0; index < count; index += 1) {
      const y = part.y + travel / 2 - (travel * index) / (count - 1),
        x = part.x + direction * offset;
      out.svg.push(
        path(`M${x} ${y}h${direction * (index % every ? length * 0.6 : length)}`, stroke(plate, mark, 'hair')),
      );
    }
    numbers?.forEach((value, index) => {
      const y = part.y + travel / 2 - (travel * index) / (numbers.length - 1);
      label(
        plate,
        {
          text: value,
          at: [part.x + direction * (offset + length + 0.7), y],
          align: direction < 0 ? 'end' : 'start',
          style: 'small',
          cap: mark.cap,
          color: mark.color,
        },
        out,
      );
    });
  },
  icon(plate, mark, out) {
    let spot;
    if (mark.side) {
      const [x, y] = edge(partNamed(plate, mark.at), SIDES[mark.side]),
        [dx, dy] = EDGES[SIDES[mark.side]],
        gap = (mark.gap ?? LABEL_GAP) + (mark.size ?? 2.4) / 2;
      spot = [x + dx * gap, y + dy * gap];
    } else spot = point(plate, mark.at);
    const at = [spot[0] + (mark.dx ?? 0), spot[1] + (mark.dy ?? 0)],
      size = mark.size ?? 2.4;
    if (mark.badge)
      out.svg.push(
        rect(at[0] - mark.badge.size / 2, at[1] - mark.badge.size / 2, mark.badge.size, mark.badge.size, {
          rx: mark.badge.radius ?? 0.6,
          fill: mark.badge.fill,
        }),
      );
    out.svg.push(
      icon(mark.icon, at, { size, color: mark.color ?? plate.panel.ink, weight: mark.weight, rotate: mark.rotate }),
    );
    out.signs.push({ x0: at[0] - size / 2, x1: at[0] + size / 2, y0: at[1] - size / 2, y1: at[1] + size / 2 });
  },
  /** A socket no patch cable goes into, such as one for a memory stick: drawn like a jack's, but part of the panel. */
  socket(plate, mark, out) {
    const [x, y] = point(plate, mark.at),
      part = { x, y, d: mark.width, socket: mark.socket, turn: mark.turn, color: mark.color };
    const [halfWidth, halfHeight] = socketReach(part);
    out.svg.push(drawSocket(part));
    out.signs.push({ x0: x - halfWidth, x1: x + halfWidth, y0: y - halfHeight, y1: y + halfHeight });
  },
  dot(plate, mark, out) {
    const [x, y] = point(plate, mark.dot);
    out.svg.push(circle(x, y, mark.r ?? 0.7, { fill: mark.color ?? plate.panel.ink }));
  },
};

/** Lays the flecks of a textured paint over an area. */
function speckled(mark, out, area) {
  const { definition, fill } = flecks(mark.speckle);
  out.svg.push(definition, area(fill));
}

function boxed(plate, mark, [x, y, width, height], out) {
  const filled = mark.fill
    ? { ...(mark.color ? stroke(plate, mark, 'frame') : {}), fill: mark.fill }
    : stroke(plate, mark, 'frame');
  out.svg.push(rect(x, y, width, height, { rx: mark.radius ?? 0.8, ...filled }));
  if (mark.speckle) speckled(mark, out, fill => rect(x, y, width, height, { rx: mark.radius ?? 0.8, fill }));
  if (!mark.free) out.frames.push({ x0: x, y0: y, x1: x + width, y1: y + height });
}

/** What printing collects: the drawing below and above the parts, and where things ended up. */
export const emptyPrint = () => ({ svg: [], top: [], texts: [], lines: [], signs: [], frames: [] });

/** Draws the marks and says where text and lines ended up, for the check against overlaps. */
export function printMarks(plate, marks, out = emptyPrint()) {
  for (const mark of expand(marks, plate)) {
    const kind = Object.keys(DRAW).find(key => mark[key] !== undefined);
    if (!kind) throw new Error(`${plate.id}: a mark of no known kind: ${JSON.stringify(mark)}`);
    if (!mark.over) {
      DRAW[kind](plate, mark, out);
      continue;
    }
    // Lettering on a key goes on top of the parts, where lying on one is meant.
    const top = emptyPrint();
    DRAW[kind](plate, mark, top);
    out.top.push(...top.svg);
    out.texts.push(...top.texts.map(text => ({ ...text, over: true })));
    out.signs.push(...top.signs);
  }
  return out;
}

/** The mark that names a part the way its rule says. */
export const nameOf = part => ({
  text: part.label,
  at: part,
  side: part.at,
  gap: part.gap,
  style: part.labelStyle ?? 'label',
  color: part.labelColor,
  cap: part.labelCap,
  length: part.labelLength,
  lead: part.labelLead,
});
