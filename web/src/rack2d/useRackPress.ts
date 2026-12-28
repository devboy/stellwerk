import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import type { CableInHand } from '../model/cableInHand';
import { createPinch } from '../views/pinch';
import { capturing, listenBeyondView, sampleOf } from '../views/pressDom';
import { createPressMachine, type PressHandlers } from '../views/pressMachine';
import { meaningOfPress, performClick, type HandFull, type PointerAt } from '../views/rackGesture';
import { toWorld, type Bounds } from './camera';
import type { CameraStore } from './cameraStore';
import { targetOfElement, type Picked } from './picking';

type Options = {
  canvas: RefObject<HTMLElement | null>;
  store: CameraStore;
  spaceHeld: RefObject<boolean>;
  hand: HandFull;
  cable: CableInHand | null;
  handlers: PressHandlers & {
    /** A second click where there is nothing to act on. */ onDoubleClickBeside(at: PointerAt): void;
  };
  pick(event: { clientX: number; clientY: number; shiftKey?: boolean }): Picked;
  /** Set while something is dragged that may be let go on a jack, which then has to be hit exactly. */
  dropping: RefObject<boolean>;
  pullsPlugs: boolean;
  /** The modules whose middle lies within these bounds on the rack. */
  modulesIn(bounds: Bounds): readonly string[];
};

/** Presses on the flat view: what the shared press needs from it, and the events that feed it. */
export function useRackPress(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [moving, setMoving] = useState(false);
  const [press] = useState(() =>
    createPressMachine({
      hand: () => latest.current.hand,
      looseCable: () => {
        const { cable } = latest.current;
        return cable?.kind === 'loose' ? { color: cable.color, lead: cable.lead } : null;
      },
      pullsPlugs: () => latest.current.pullsPlugs,
      panning: () => latest.current.spaceHeld.current,
      // What is under the pointer is drawn there, so it can be taken hold of.
      aim: ({ x, y }, shift) => ({
        target: latest.current.pick({ clientX: x, clientY: y, shiftKey: shift }).target,
        grabbable: true,
      }),
      handlers: () => latest.current.handlers,
      grabView() {
        const { store } = latest.current,
          from = store.camera;
        return { move: (dx, dy) => store.panBy(dx, dy), restore: () => store.jumpTo(from) };
      },
      modulesIn(box) {
        const { store, canvas, modulesIn } = latest.current,
          { left, top } = canvas.current!.getBoundingClientRect();
        const from = toWorld(store.camera, { x: box.left - left, y: box.top - top }),
          until = toWorld(store.camera, { x: box.right - left, y: box.bottom - top });
        return modulesIn({ ...from, width: until.x - from.x, height: until.y - from.y });
      },
      doubleClickBeside: at => latest.current.handlers.onDoubleClickBeside(at),
      ...capturing(() => latest.current.canvas.current),
      changed(phase) {
        latest.current.dropping.current = phase === 'pull' || phase === 'carry';
        setMoving(phase === 'camera' || phase === 'pan' || phase === 'turn');
      },
    }),
  );
  const [pinch] = useState(() =>
    createPinch({
      began: firstPointerId => press.cancel(firstPointerId),
      moved({ spread, dx, dy, x, y }) {
        const { store, canvas } = latest.current,
          { left, top } = canvas.current!.getBoundingClientRect();
        store.panBy(dx, dy);
        store.zoomAt({ x: x - left, y: y - top }, spread);
      },
    }),
  );
  useEffect(() => listenBeyondView(press), [press]);
  useEffect(() => press.cableChanged(options.cable?.kind ?? null), [options.cable?.kind]);

  const events = {
    onPointerDown(event: PointerEvent) {
      if (!pinch.take(event)) press.down(sampleOf(event));
    },
    onPointerUp(event: PointerEvent) {
      if (!pinch.take(event)) press.up(sampleOf(event));
    },
    onPointerCancel(event: PointerEvent) {
      if (!pinch.take(event)) press.cancel(event.pointerId);
    },
    onLostPointerCapture(event: PointerEvent) {
      press.lostCapture(event.pointerId, event.buttons);
    },
    onMouseDown(event: MouseEvent<HTMLElement>) {
      // Without the default action nothing is selected or dragged as an image; the focus then has to be set by hand.
      event.preventDefault();
      const canvas = latest.current.canvas.current!;
      canvas.toggleAttribute('data-focused-by-pointer', true);
      canvas.focus({ preventScroll: true });
    },
    onBlur(event: FocusEvent<HTMLElement>) {
      event.currentTarget.removeAttribute('data-focused-by-pointer');
    },
    onContextMenu(event: MouseEvent<HTMLElement>) {
      event.preventDefault();
    },
    onClick(event: MouseEvent<HTMLElement>) {
      // Assistive technology activates jacks and controls with a click that has no pointer press before it.
      if (event.detail !== 0) return;
      const { handlers, hand } = latest.current,
        target = targetOfElement(event.target as Element);
      performClick(handlers, meaningOfPress({ target, hand }).click, target);
    },
  };
  /** Returns false for a move of a second pointer, which is not to point either. */
  const move = (event: PointerEvent): boolean => {
    if (pinch.take(event)) return false;
    const at = sampleOf(event);
    if (!press.move(at)) return false;
    press.follow(at);
    return true;
  };
  return { events, move, moving, followPress: press.grip, pinching: pinch.active };
}
