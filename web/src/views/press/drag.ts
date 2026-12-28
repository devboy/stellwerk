import { beginBroughtIn, pullFrom, wantsToMove, type PointerAt } from '../rackGesture.ts';
import type { PointerSample, PressSurface } from '../pressMachine.ts';
import type { Pressed } from './holder.ts';

export function drawBox(surface: PressSurface, { press: { start } }: Pressed, to: PointerAt, done: boolean): void {
  const box = {
    left: Math.min(start.x, to.x),
    top: Math.min(start.y, to.y),
    right: Math.max(start.x, to.x),
    bottom: Math.max(start.y, to.y),
  };
  surface.handlers().onBox({ ...box, ids: surface.modulesIn(box), done });
}

/** Dragged here from the holder at the edge, which lies over the view: a press that is pulling from the start, or null. */
export function broughtIn(surface: PressSurface, at: PointerSample): Pressed | null {
  const cable = at.buttons === 1 ? surface.looseCable() : null;
  if (cable === null) return null;
  surface.capture(at.pointerId);
  return {
    phase: 'pull',
    pointerId: at.pointerId,
    press: beginBroughtIn(at, at.time),
    meaning: { drag: 'pull', click: null },
    target: { on: 'holder', ...cable },
    hand: 'empty',
    shift: false,
    last: at,
    view: null,
    turn: null,
  };
}

function startDrag(surface: PressSurface, pressed: Pressed, at: PointerAt, changed: () => void): void {
  const { drag } = pressed.meaning;
  pressed.phase = drag;
  changed();
  if (drag === 'pull') {
    // The browser may have taken the capture away since the button went down.
    surface.capture(pressed.pointerId);
    pullFrom(surface.handlers(), pressed.target);
  } else if (drag === 'camera' || drag === 'pan') {
    pressed.view = surface.grabView(drag);
    if (wantsToMove(pressed.target, pressed.hand, pressed.meaning)) surface.handlers().onDragInstead(at);
  }
}

/** Brings what a press drags up to here, starting the drag once it has gone far enough. */
export function followDrag(surface: PressSurface, pressed: Pressed, at: PointerAt, changed: () => void): void {
  const dragged = pressed.press.move(at);
  if (pressed.phase === 'waiting') {
    if (!dragged) return;
    startDrag(surface, pressed, at, changed);
  }
  const from = pressed.last;
  pressed.last = at;
  if (pressed.phase === 'box') drawBox(surface, pressed, at, false);
  else if (pressed.phase === 'pull') surface.pulled?.(at);
  else if (pressed.phase === 'turn') pressed.turn!.by(at.x - pressed.press.start.x, at.y - pressed.press.start.y);
  else if (at.x !== from.x || at.y !== from.y) pressed.view?.move(at.x - from.x, at.y - from.y, at);
}
