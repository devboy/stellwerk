// What makes a drawing unreadable: lettering that runs into other lettering, into hardware, off the panel, or has a
// line through it.
import { LEVER } from './hardware.mjs';
import { reach } from './model.mjs';
import { around } from './svg.mjs';

/** Lettering this close to anything else reads as touching it. */
const CLEAR = 0.3;

const meet = (a, b, clear = 0) =>
  a.x0 < b.x1 + clear && a.x1 > b.x0 - clear && a.y0 < b.y1 + clear && a.y1 > b.y0 - clear;

/** Whether a box lies across the outline of a printed frame or ring: neither clear of it inside nor outside. */
function straddles(box, frame) {
  if (frame.r === undefined) {
    const inside =
      box.x0 >= frame.x0 + CLEAR &&
      box.x1 <= frame.x1 - CLEAR &&
      box.y0 >= frame.y0 + CLEAR &&
      box.y1 <= frame.y1 - CLEAR;
    return !inside && meet(box, frame, CLEAR);
  }
  const nearest = Math.hypot(
    Math.max(box.x0 - frame.x, 0, frame.x - box.x1),
    Math.max(box.y0 - frame.y, 0, frame.y - box.y1),
  );
  const farthest = Math.hypot(
    Math.max(Math.abs(box.x0 - frame.x), Math.abs(box.x1 - frame.x)),
    Math.max(Math.abs(box.y0 - frame.y), Math.abs(box.y1 - frame.y)),
  );
  return nearest < frame.r + CLEAR && farthest > frame.r - CLEAR;
}

/** A slot may lean, so points of the box are asked whether they lie in it as it stands. */
function hitsSlot(box, { x, y, slot }) {
  const angle = (slot.angleDeg * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const across = Math.max(slot.width, slot.capWidth) / 2 + CLEAR,
    along = slot.length / 2 + CLEAR;
  const columns = Math.ceil((box.x1 - box.x0) / 0.4) || 1,
    rows = Math.ceil((box.y1 - box.y0) / 0.4) || 1;
  for (let column = 0; column <= columns; column += 1) {
    for (let row = 0; row <= rows; row += 1) {
      const dx = box.x0 + ((box.x1 - box.x0) * column) / columns - x,
        dy = box.y0 + ((box.y1 - box.y0) * row) / rows - y;
      if (Math.abs(dx * cos + dy * sin) < across && Math.abs(dy * cos - dx * sin) < along) return true;
    }
  }
  return false;
}

/** A lever stands out from its nut, to where its ball ends. */
function hitsLever(box, { x, y, d, lean, angleDeg = 0 }) {
  const tip = around([x, y], (d / 2) * LEVER * lean, angleDeg),
    ball = (d / 2) * 0.38 + CLEAR / 2;
  return crosses({ x0: box.x0 - ball, x1: box.x1 + ball, y0: box.y0 - ball, y1: box.y1 + ball }, [[x, y], tip]);
}

/** Whether a box runs into the round or slotted body of a part. */
function hits(box, part) {
  const [halfWidth, halfHeight] = reach(part);
  if (part.slot) return hitsSlot(box, part);
  if (part.shape === 'toggle' && hitsLever(box, part)) return true;
  // A key or a flat socket is not round: its box is what is in the way.
  if (part.key || halfWidth !== halfHeight)
    return meet(
      box,
      { x0: part.x - halfWidth, x1: part.x + halfWidth, y0: part.y - halfHeight, y1: part.y + halfHeight },
      CLEAR,
    );
  const x = Math.max(box.x0, Math.min(part.x, box.x1)),
    y = Math.max(box.y0, Math.min(part.y, box.y1));
  return Math.hypot(x - part.x, y - part.y) < part.d / 2 + CLEAR / 2;
}

function crosses(box, [from, to]) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]),
    steps = Math.max(1, Math.ceil(length / 0.4));
  for (let step = 0; step <= steps; step += 1) {
    const x = from[0] + ((to[0] - from[0]) * step) / steps,
      y = from[1] + ((to[1] - from[1]) * step) / steps;
    if (x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1) return true;
  }
  return false;
}

export const screwBox = ({ x, y }) => ({ x0: x - 3, x1: x + 3, y0: y - 1.7, y1: y + 1.7 });

const headBox = ({ x, y, diameterMm: d }) => ({ x0: x - d / 2, x1: x + d / 2, y0: y - d / 2, y1: y + d / 2 });

const socketBox = socket => {
  const [halfWidth, halfHeight] = reach(socket);
  return { x0: socket.x - halfWidth, x1: socket.x + halfWidth, y0: socket.y - halfHeight, y1: socket.y + halfHeight };
};

/** All a plate has of a keyboard: the field of its white keys, on which nothing can be printed. */
const keyBoxes = ({ keyboard: field }) =>
  field ? [{ x0: field.x, x1: field.x + field.widthMm, y0: field.y, y1: field.y + field.whiteMm }] : [];

/** Whether a text could be set here: clear of the edges, screws, sockets, keyboard, parts and the other texts. */
export function isFree(plate, box, texts) {
  return (
    box.x0 >= 0.4 &&
    box.x1 <= plate.width - 0.4 &&
    box.y0 >= 0.4 &&
    box.y1 <= plate.height - 0.4 &&
    !plate.screws.some(screw => meet(box, screwBox(screw))) &&
    !plate.screwHeads.some(head => meet(box, headBox(head))) &&
    !plate.sockets.some(socket => meet(box, socketBox(socket))) &&
    !keyBoxes(plate).some(keys => meet(box, keys)) &&
    !plate.parts.some(part => hits(box, part)) &&
    !texts.some(text => meet(box, text))
  );
}

/** A name counts as near a part when its lettering or sign starts within this distance of the part's rim. */
const NEAR_MM = 6;

/**
 * Jacks and controls with no lettering near them. A description says `"unnamed": true` for one the module itself leaves
 * unnamed, so that a forgotten label is told apart.
 */
export function unnamed(plate, { texts, signs }) {
  return plate.parts
    .filter(
      part =>
        !part.unnamed &&
        !part.label &&
        ![...texts, ...signs].some(text => {
          const [halfWidth, halfHeight] = reach(part);
          const dx = Math.max(text.x0 - part.x - halfWidth, part.x - halfWidth - text.x1, 0),
            dy = Math.max(text.y0 - part.y - halfHeight, part.y - halfHeight - text.y1, 0);
          return Math.hypot(dx, dy) < NEAR_MM;
        }),
    )
    .map(part => `${part.shape} ${part.id} has no label near it`);
}

export function collisions(plate, { texts, lines, frames }) {
  const found = [];
  texts.forEach((text, index) => {
    if (text.x0 < 0 || text.x1 > plate.width || text.y0 < 0 || text.y1 > plate.height)
      found.push(`"${text.text}" runs off the panel`);
    if (text.missing?.length)
      found.push(`"${text.text}": the font has no ${text.missing.join(' ')} (use an icon or a shape)`);
    const at = ` at ${((text.x0 + text.x1) / 2).toFixed(1)} ${((text.y0 + text.y1) / 2).toFixed(1)}`;
    for (const other of texts.slice(index + 1))
      if ((!text.of || other.of !== text.of) && meet(text, other, CLEAR))
        found.push(`"${text.text}"${at} touches "${other.text}"`);
    if (!text.over)
      for (const part of plate.parts)
        if (hits(text, part)) found.push(`"${text.text}"${at} touches ${part.shape} ${part.id}`);
    for (const head of plate.screwHeads)
      if (meet(text, headBox(head))) found.push(`"${text.text}"${at} runs into a screw head`);
    for (const socket of plate.sockets)
      if (meet(text, socketBox(socket))) found.push(`"${text.text}"${at} runs into a socket`);
    for (const keys of keyBoxes(plate)) if (meet(text, keys)) found.push(`"${text.text}"${at} runs into the keyboard`);
    for (const screw of plate.screws)
      if (meet(text, screwBox(screw))) found.push(`"${text.text}"${at} runs into a screw`);
    if (!text.badge && frames.some(frame => straddles(text, frame))) found.push(`"${text.text}"${at} touches a frame`);
    if (!text.badge && lines.some(segment => crosses(text, segment)))
      found.push(`a line runs through "${text.text}"${at}`);
  });
  // A turned line is several boxes; each of its faults is said once.
  const spot = / at -?[\d.]+ -?[\d.]+/;
  return [...new Map(found.map(issue => [issue.replace(spot, ''), issue])).values()];
}
