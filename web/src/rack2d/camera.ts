export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Bounds = Point & Size;
export type Insets = { left: number; right: number; top: number; bottom: number };

/** Shows rack millimetres on screen: `screen = world * scale + (x, y)`, in CSS pixels from the canvas's top left. */
export type Camera = Point & { scale: number };

/** A module looked at closely: the camera that shows it as a whole, and where it stands. */
export type CloseShot = { camera: Camera; face: Bounds };

/**
 * What the camera looks at, the canvas it looks through, and how far something lies over that canvas from its edges.
 * `room` is what a view of the whole keeps free of the content at each edge. In focus the camera keeps to the module
 * instead of the rack.
 */
export type Stage = { content: Bounds; view: Size; covered?: Insets; room?: Insets; focus?: CloseShot | null };

/** The edge of a rack that is larger than the window comes into the window by this much of its size at most. */
const EDGE = 0.12;
/** Over this much of the window a movement slows down before it ends. */
const SOFT = 0.06;
const UNCOVERED: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
/**
 * The closest view, in pixels per millimetre: more than twice the size of the real thing on a laptop. A jack is then as
 * large as a button and the print beside it reads, and the panel pictures are still about as fine as the screen.
 */
export const CLOSEST = 12;
/**
 * Close up: at least this many times nearer than the module as a whole, or until only this much of it is in the picture,
 * and a little further back. Zoomed out, it can still be nudged by this part of the window.
 */
const CLOSE = { nearer: 3, seenMm: 60, further: 1.2, give: 0.04, soft: 0.25 };

export function toScreen(camera: Camera, point: Point): Point {
  return { x: point.x * camera.scale + camera.x, y: point.y * camera.scale + camera.y };
}

export function toWorld(camera: Camera, point: Point): Point {
  return { x: (point.x - camera.x) / camera.scale, y: (point.y - camera.y) / camera.scale };
}

export function boundsOnScreen(camera: Camera, bounds: Bounds): Bounds {
  return { ...toScreen(camera, bounds), width: bounds.width * camera.scale, height: bounds.height * camera.scale };
}

/** Whether all of this is in the part of the canvas that nothing lies over. */
export function inSight(camera: Camera, bounds: Bounds, { view, covered = UNCOVERED }: Stage) {
  const { x, y, width, height } = boundsOnScreen(camera, bounds),
    slack = 0.5;
  return (
    x >= covered.left - slack &&
    y >= covered.top - slack &&
    x + width <= view.width - covered.right + slack &&
    y + height <= view.height - covered.bottom + slack
  );
}

function fitScale(view: Size, size: Size) {
  return Math.min(view.width / size.width, view.height / size.height);
}

/** How far out and how close one can zoom: never farther out than where the whole is seen. */
export function scaleRange({ content, view, room = UNCOVERED, focus }: Stage) {
  if (focus) {
    const { scale } = focus.camera;
    return { min: scale / CLOSE.further, max: Math.max(scale * CLOSE.nearer, view.height / CLOSE.seenMm) };
  }
  const min = frame(content, view, room).scale;
  return { min, max: Math.max(min, CLOSEST) };
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

type Range = [least: number, most: number];

/**
 * Where content of this length may start on screen, in one direction. While it fits into the uncovered part of the
 * window, it stays in there. A longer one can be moved until its end is a little way inside, or at what covers the window
 * there if that reaches farther. Both rules meet where it just fits.
 */
function startRange(length: number, view: number, before: number, after: number): Range {
  const room = view - before - after,
    inward = (covered: number) => clamp(length - room, 0, Math.max(0, view * EDGE - covered));
  return [before + Math.min(0, room - length) - inward(after), before + Math.max(0, room - length) + inward(before)];
}

/** How far a camera of this scale can go in focus: farther from the module's middle the closer it is, so it never leaves the picture. */
function closeReach(scale: number, { camera, face }: CloseShot, view: Size): { x: Range; y: Range } {
  const along = (origin: number, length: number, shift: number): Range => {
    const middle = origin + length / 2,
      /** Where on screen the middle of the module is when it is seen as a whole. */
      at = middle * camera.scale + shift,
      give = (length / 2) * Math.max(0, 1 - camera.scale / scale) + (CLOSE.give * view.height) / scale;
    return [at - (middle + give) * scale, at - (middle - give) * scale];
  };
  return { x: along(face.x, face.width, camera.x), y: along(face.y, face.height, camera.y) };
}

/** How far a camera of this scale can go. */
function reach(scale: number, { content, view, covered = UNCOVERED, focus }: Stage): { x: Range; y: Range } {
  if (focus) return closeReach(scale, focus, view);
  const along = (origin: number, length: number, room: number, before: number, after: number) =>
    startRange(length * scale, room, before, after).map(start => start - origin * scale) as Range;
  return {
    x: along(content.x, content.width, view.width, covered.left, covered.right),
    y: along(content.y, content.height, view.height, covered.top, covered.bottom),
  };
}

/**
 * The same look in another free part of the canvas. A rack wholly in sight stays in sight, and only shrinks if it would
 * not fit; a closer look only moves along.
 */
export function movedInto(camera: Camera, { content, view }: Stage, from: Insets, to: Insets): Camera {
  const free = ({ left, right, top, bottom }: Insets): Bounds => ({
    x: left,
    y: top,
    width: view.width - left - right,
    height: view.height - top - bottom,
  });
  const was = free(from),
    now = free(to),
    rack = boundsOnScreen(camera, content);
  const inSight =
    rack.x >= was.x - 1 &&
    rack.y >= was.y - 1 &&
    rack.x + rack.width <= was.x + was.width + 1 &&
    rack.y + rack.height <= was.y + was.height + 1;
  const ratio = inSight ? Math.min(1, now.width / rack.width, now.height / rack.height) : 1;
  const along = (axis: 'x' | 'y', length: 'width' | 'height') => {
    const middle = was[axis] + was[length] / 2,
      shifted = camera[axis] + now[axis] + now[length] / 2 - middle;
    if (!inSight) return shifted;
    const start = now[axis] + now[length] / 2 + (rack[axis] + rack[length] / 2 - middle) - (rack[length] * ratio) / 2,
      kept = clamp(start, now[axis], now[axis] + now[length] - rack[length] * ratio);
    return kept - content[axis] * camera.scale * ratio;
  };
  return { scale: camera.scale * ratio, x: along('x', 'width'), y: along('y', 'height') };
}

/** The nearest camera that keeps the rack in the picture. */
export function keepInView(camera: Camera, stage: Stage): Camera {
  const { x, y } = reach(camera.scale, stage);
  return { scale: camera.scale, x: clamp(camera.x, ...x), y: clamp(camera.y, ...y) };
}

/**
 * `next`, no farther out of bounds than `before` was, or than this share of it. So a movement never leads out, and it does
 * not pull back at once what a jump to one module has put out there.
 */
export function heldBack(next: Camera, stage: Stage, before: Camera, stageBefore = stage, share = 1): Camera {
  const from = reach(before.scale, stageBefore),
    to = reach(next.scale, stage);
  const along = (axis: 'x' | 'y') => {
    const excess = (before[axis] - clamp(before[axis], ...from[axis])) * share;
    return clamp(next[axis], to[axis][0] + Math.min(0, excess), to[axis][1] + Math.max(0, excess));
  };
  return { scale: next.scale, x: along('x'), y: along('y') };
}

/** A step that slows down before the end of the range and never passes it. Two small steps lead where one large one does. */
function softly(at: number, by: number, [least, most]: Range, soft: number): number {
  const way = Math.sign(by),
    room = ((way > 0 ? most : least) - at) * way;
  if (!way || room <= 0) return at;
  const zone = Math.min(soft, (most - least) / 2),
    free = Math.max(0, room - zone),
    far = Math.abs(by);
  return far <= free ? at + by : at + way * (room - Math.min(room, zone) * Math.exp((free - far) / zone));
}

export function panBy(camera: Camera, dx: number, dy: number, stage: Stage): Camera {
  const { x, y } = reach(camera.scale, stage);
  return {
    scale: camera.scale,
    x: softly(camera.x, dx, x, stage.view.width * SOFT),
    y: softly(camera.y, dy, y, stage.view.height * SOFT),
  };
}

function scaledAbout(camera: Camera, at: Point, scale: number): Camera {
  const ratio = scale / camera.scale;
  return { scale, x: at.x - (at.x - camera.x) * ratio, y: at.y - (at.y - camera.y) * ratio };
}

/**
 * Zooms while the point at `at` stays where it is. Coming closer to a point of the rack it stays there, wherever that
 * leaves the edges: the rack is under the pointer. Otherwise the picture slides along as far as the rack has to stay in
 * it, and what had gone beyond comes back on the way out to the view of the whole. A camera that something else has put
 * beyond the range of scales is not pulled back, and goes no farther out of it.
 */
export function zoomAt(camera: Camera, at: Point, factor: number, stage: Stage): Camera {
  const { min, max } = scaleRange(stage);
  const scale = stage.focus
    ? Math.exp(softly(Math.log(camera.scale), Math.log(factor), [Math.log(min), Math.log(max)], CLOSE.soft))
    : clamp(camera.scale * factor, Math.min(min, camera.scale), Math.max(max, camera.scale));
  const next = scaledAbout(camera, at, scale),
    { x, y, width, height } = boundsOnScreen(camera, stage.content),
    onContent = at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;
  if (!stage.focus && onContent && scale >= camera.scale) return next;
  const share = scale < camera.scale && camera.scale > min ? Math.max(0, scale - min) / (camera.scale - min) : 1;
  return heldBack(next, stage, camera, stage, share);
}

/** The nearest camera of a scale in the range that keeps the rack in the picture: for one kept from another window. */
export function withinRange(camera: Camera, stage: Stage): Camera {
  const { min, max } = scaleRange(stage),
    middle = { x: stage.view.width / 2, y: stage.view.height / 2 };
  return keepInView(scaledAbout(camera, middle, clamp(camera.scale, min, max)), stage);
}

/** Centres the bounds in the part of the canvas that nothing covers, as large as fits. */
export function frame(bounds: Bounds, view: Size, insets: Insets, largest = Infinity): Camera {
  const room = {
    width: Math.max(1, view.width - insets.left - insets.right),
    height: Math.max(1, view.height - insets.top - insets.bottom),
  };
  const scale = Math.min(largest, fitScale(room, bounds));
  return {
    scale,
    x: insets.left + (room.width - bounds.width * scale) / 2 - bounds.x * scale,
    y: insets.top + (room.height - bounds.height * scale) / 2 - bounds.y * scale,
  };
}

/** A straight flight: everything moves away from, or towards, the one point both cameras show in the same place. */
export function between(from: Camera, to: Camera, progress: number): Camera {
  if (progress >= 1) return to;
  const ratio = to.scale / from.scale;
  if (Math.abs(Math.log(ratio)) < 0.01) {
    const mix = (a: number, b: number) => a + (b - a) * progress;
    return { scale: mix(from.scale, to.scale), x: mix(from.x, to.x), y: mix(from.y, to.y) };
  }
  const still = { x: (to.x - from.x * ratio) / (1 - ratio), y: (to.y - from.y * ratio) / (1 - ratio) };
  return scaledAbout(from, still, from.scale * ratio ** progress);
}

export function sameCamera(a: Camera, b: Camera) {
  return Math.abs(a.scale / b.scale - 1) < 1e-3 && Math.abs(a.x - b.x) < 1.5 && Math.abs(a.y - b.y) < 1.5;
}
