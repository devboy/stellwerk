import type { HeldOffer } from '../model/leads.ts';
import * as THREE from 'three';
import type { CableSide } from '../model/cableInHand.ts';
import type { Endpoint } from '../generated/contracts.ts';
import type { PlugTarget } from '../model/patchTarget.ts';
import { cursorOver, jackOf, type PointerAt } from '../views/rackGesture.ts';
import { coveredBy } from '../views/covering.ts';
import { wheelTravel } from '../views/wheelTravel.ts';
import { capturing, listenBeyondView, sampleOf } from '../views/pressDom.ts';
import { createPressMachine } from '../views/pressMachine.ts';
import { pointerHeld } from '../views/openMenu.ts';
import type { SceneProps } from '../views/scene.ts';
import { handlersOf, handOf } from '../views/deskHandlers.ts';
import type { Point } from '../model/moduleInHand.ts';
import type { ScreenBox } from '../overlays/placement.ts';
import { aimAlong, type Aimed } from './aim.ts';
import { createPinch } from '../views/pinch.ts';
import type { PickCable } from './cablePicker.ts';
import type { CameraRig } from './cameraRig.ts';
import type { Picker } from './picker.ts';
import type { DeskPointer } from './view/deskPointer.ts';

/** Marks an overlay that belongs to what is hovered, so that going there doesn't end the hover. */
const KEEPS_HOVER = '[data-keeps-hover]';

/** What the pointer is over: a module or a part of it, a cable, or a plug, which is a cable in a jack. */
export type HoverTarget = {
  instanceId?: string;
  site?: { kind: 'port' | 'control'; id: string };
  cable?: { id: string; side?: CableSide; at: THREE.Vector3 };
  holder?: HeldOffer;
};

export type PointerWorld = {
  /** Whether the 3D view is the one being used; its keyboard shortcuts must not act while it is hidden. */
  active(): boolean;
  canvas: HTMLCanvasElement;
  rig: CameraRig;
  picker: Picker;
  props(): SceneProps;
  /** Whether a module is not to be seen, so that the pointer goes through it. */
  unseen(instanceId: string): boolean;
  onHover(target: HoverTarget | null): void;
  /** The cables that can be pointed at, and the plug on top of a jack. */
  cables(): Iterable<PickCable>;
  topPlug(jack: Endpoint): PlugTarget | null;
  /** The plug the ray meets exactly as it is drawn, before any cable. */
  plugUnder(ray: THREE.Ray): { cableId: string; side: CableSide; distance: number } | null;
  /** The lead in the holder that the ray meets before `limit`. */
  holder(ray: THREE.Ray, limit: number): (HeldOffer & { distance: number }) | null;
  /** Moves the cable in hand to where the pointer is, over a jack if there is one within reach. */
  onHand(ray: THREE.Ray, jack: Endpoint | null, cameraMoves: boolean): void;
  /** Moves the modules in hand to where the pointer is. */
  onCarry(ray: THREE.Ray): void;
  /** Where the ray holds a module that stands in a row, or null beside it. */
  gripOn(ray: THREE.Ray, instanceId: string): Point | null;
  /** Whether the ray meets the case of the rack at hand. */
  hitsCase(ray: THREE.Ray): boolean;
  /** A second click where there is nothing to act on. */
  onDoubleClickBeside(ray: THREE.Ray): void;
  /** The cable in hand was just plugged in here. */
  onPlugIn(jack: Endpoint): void;
  /** The modules whose middle lies in a box on the canvas. */
  modulesIn(box: ScreenBox): readonly string[];
  onCameraGesture(): void;
  /** What of the desk beside the rack at hand the pointer may be on. */
  desk: DeskPointer;
  /** Asks for `flush` to run before the next frame. */
  schedule(): void;
};

export type PointerInput = {
  /** Handles the latest pointer position. Called at most once per frame, however many events arrived. */
  flush(): void;
  /** The hand was filled or emptied, or the picture moved under a pointer at rest. */
  refresh(): void;
  /** Goes on with a press that began on a grip over the picture. Letting go somewhere else puts down what it took. */
  followPress(pointerId: number, start: PointerAt, time: number): boolean;
  dispose(): void;
};

/** The pointer on the 3D picture: what it is on, at most once per frame, and what the shared press needs from the view. */
export function createPointerInput(world: PointerWorld): PointerInput {
  const { canvas, rig } = world;
  const raycaster = new THREE.Raycaster();
  const cursor = new THREE.Vector2();
  let pending: PointerAt | null = null,
    last: PointerAt | null = null,
    zoomed = false,
    spaceHeld = false;
  let rect: DOMRect | null = null;

  const bounds = () => (rect ??= canvas.getBoundingClientRect());
  const rayAt = ({ x, y }: PointerAt) => {
    const { left, top, width, height } = bounds();
    cursor.set(((x - left) / width) * 2 - 1, (-(y - top) / height) * 2 + 1);
    raycaster.setFromCamera(cursor, rig.camera);
    return raycaster.ray;
  };
  const middle = (): PointerAt => {
    const { left, top, width, height } = bounds();
    return { x: left + width / 2, y: top + height / 2 };
  };
  const hand = () => handOf(world.props());

  const aim = (at: PointerAt, shift = false): Aimed & { snap?: Endpoint | null } => {
    const { cableInHand, selectedCableIds } = world.props(),
      dragged = press.phase() === 'pull' || press.phase() === 'carry';
    // Something dragged never goes through what lies over the picture.
    const covering = cableInHand && dragged ? coveredBy(canvas, at) : null;
    if (covering) return { target: covering, gripOn: () => null, onPlug: false, hover: null };
    const ray = rayAt(at),
      desk = dragged || hand() === 'empty' ? world.desk.under(ray, dragged) : null;
    if (desk)
      return {
        target: { on: 'desk', at: desk.target },
        snap: desk.snap,
        gripOn: () => null,
        onPlug: desk.target.on === 'plug',
        hover: null,
      };
    const aimed = aimAlong(world, ray, shift && selectedCableIds.size > 0, dragged),
      atHand = world.props().desk?.atHand;
    // On a desk the case of the rack at hand is that rack, as the body of a device is that device.
    return aimed.target.on === 'nothing' && atHand && hand() === 'empty' && world.hitsCase(ray)
      ? { ...aimed, target: { on: 'desk', at: { on: 'thing', thing: atHand } } }
      : aimed;
  };

  /** Shows what the pointer is on, with a cable in the hand or none. */
  const point = (at: PointerAt) => {
    const ray = rayAt(at),
      full = hand(),
      { hover, onPlug, snap, ...pointed } = aim(at),
      { target } = pointed,
      // A jack of the desk under the pointer is shown and taken like one of the rack.
      device = world.desk.hover(ray),
      over = device?.site && { instanceId: device.instanceId!, portId: device.site.id };
    // As long as letting go would only put the plug back, no jack is named.
    const counts = press.meansSomething(at) && !pointerHeld(world.props());
    if (full === 'cable') world.onHand(ray, counts ? (snap ?? over ?? jackOf(target)) : null, zoomed);
    zoomed = false;
    canvas.style.cursor =
      press.phase() === 'pull'
        ? 'grabbing'
        : spaceHeld
          ? 'grab'
          : pointerHeld(world.props())
            ? 'default'
            : target.on === 'plug' && !onPlug
              ? 'pointer'
              : cursorOver(target, full);
    world.props().onPoint(pointed);
    world.onHover(counts ? (device ?? hover) : null);
  };

  const press = createPressMachine({
    hand,
    looseCable() {
      const { cableInHand } = world.props();
      return cableInHand?.kind === 'loose' ? { color: cableInHand.color, lead: cableInHand.lead } : null;
    },
    pullsPlugs: () => world.props().pullsPlugs,
    panning: () => spaceHeld,
    aim(at, shift) {
      const { target, onPlug } = aim(at, shift);
      return { target, grabbable: onPlug || target.on === 'holder' };
    },
    handlers: () => handlersOf(world.props()),
    grabView(by) {
      world.onCameraGesture();
      const from = rig.pose(),
        withCable = hand() === 'cable';
      return {
        move(dx, dy, at) {
          if (by === 'pan') rig.pan(dx, dy, canvas.clientHeight);
          else rig.orbit(dx, dy, canvas.clientHeight);
          if (withCable) world.onHand(rayAt(at), null, true);
        },
        restore: () => rig.setPose(from),
      };
    },
    modulesIn(box) {
      const { left, top } = bounds();
      return world.modulesIn({
        left: box.left - left,
        right: box.right - left,
        top: box.top - top,
        bottom: box.bottom - top,
      });
    },
    doubleClickBeside: at => world.onDoubleClickBeside(rayAt(at)),
    pulled: point,
    arrive(at) {
      pending = at;
      flush();
    },
    pushIn: jack => world.onPlugIn(jack),
    ...capturing(() => canvas),
    // A move that was still to be handled belonged to the press that is over.
    changed(phase) {
      if (phase === 'idle') pending = null;
    },
  });

  const flush = () => {
    const at = pending;
    pending = null;
    if (!at) return;
    const rested = at.x === last?.x && at.y === last.y,
      { drop } = world.props().rack ?? {};
    last = at;
    if (press.follow(at)) return;
    const full = hand();
    // A place that was offered stays until the pointer really moves.
    if (full === 'modules' && rested && drop && drop.aim.on !== 'nowhere') return;
    // A thing only goes along with a pointer that moves: taking it by the keys or by a click leaves it where it is.
    if (full === 'thing') {
      if (!rested) world.desk.carry(rayAt(at));
      canvas.style.cursor = 'grabbing';
      world.onHover(null);
      return;
    }
    if (full === 'modules') {
      world.onCarry(rayAt(at));
      canvas.style.cursor = 'grabbing';
      world.onHover(null);
      return;
    }
    point(at);
  };

  const pinch = createPinch({
    began(firstPointerId) {
      press.cancel(firstPointerId);
      world.desk.cancel();
      pending = null;
      world.onHover(null);
    },
    moved({ spread, dx, dy }) {
      world.onCameraGesture();
      rig.pan(dx, dy, canvas.clientHeight);
      // As far as the fingers spread, so much closer: the rig takes wheel travel, a thousand of which is a factor of e.
      rig.zoom(-1000 * Math.log(spread));
      zoomed = true;
    },
  });

  /** The desk has the event: what the pointer did on the rack is over. A press that began on the rack stays its own. */
  const onDesk = (event: PointerEvent) => {
    if (press.phase() !== 'idle' || !world.desk.take(event, rayAt)) return false;
    pending = null;
    return true;
  };
  const listeners: { [Type in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[Type]) => void } = {
    pointerdown(event) {
      // A finger says where it is only as it comes down.
      if (event.isPrimary) world.desk.follow(sampleOf(event), rayAt(sampleOf(event)));
      if (pinch.take(event) || onDesk(event)) return;
      if (press.phase() !== 'idle') return;
      const at = sampleOf(event);
      pending = at;
      flush();
      rect = null;
      press.down(at);
    },
    pointermove(event) {
      const phase = press.phase();
      if (event.isPrimary && phase !== 'camera' && phase !== 'pan') {
        const at = sampleOf(event);
        world.desk.follow(at, rayAt(at));
      }
      if (pinch.take(event) || onDesk(event)) return;
      const at = sampleOf(event);
      if (!press.move(at)) return;
      pending = at;
      world.schedule();
    },
    pointerup(event) {
      if (pinch.take(event) || onDesk(event)) return;
      const at = sampleOf(event);
      if (!press.up(at)) return;
      pending = at;
      world.schedule();
    },
    pointerleave(event) {
      if (press.phase() !== 'idle' || onDesk(event)) return;
      pending = null;
      if (event.relatedTarget instanceof Element && event.relatedTarget.closest(KEEPS_HOVER)) return;
      world.onHover(null);
      world.props().onPoint(null);
    },
    pointercancel(event) {
      if (pinch.take(event) || onDesk(event)) return;
      press.cancel(event.pointerId);
    },
    lostpointercapture(event) {
      press.lostCapture(event.pointerId, event.buttons);
    },
    wheel(event) {
      event.preventDefault();
      world.onCameraGesture();
      rig.zoom(wheelTravel(event).y * (event.ctrlKey ? 6 : 1));
      zoomed = true;
      if (!press.holds()) pending = { x: event.clientX, y: event.clientY };
    },
    contextmenu(event) {
      event.preventDefault();
    },
  };
  const typing = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('input, textarea, select, [contenteditable]');
  const space = (event: KeyboardEvent) => {
    if (!world.active() || event.code !== 'Space' || typing(event.target)) return;
    spaceHeld = event.type === 'keydown' && canvas.matches(':hover');
    if (spaceHeld) event.preventDefault();
    canvas.style.cursor = spaceHeld ? 'grab' : '';
  };
  const forgetRect = () => {
    rect = null;
  };
  const leaveWindow = () => {
    spaceHeld = false;
  };

  for (const [type, listener] of Object.entries(listeners))
    canvas.addEventListener(type, listener as EventListener, { passive: type !== 'wheel' && type !== 'contextmenu' });
  const stopListening = listenBeyondView(press, () => world.active());
  window.addEventListener('keydown', space, true);
  window.addEventListener('keyup', space, true);
  window.addEventListener('blur', leaveWindow);
  window.addEventListener('scroll', forgetRect, { passive: true, capture: true });
  window.addEventListener('resize', forgetRect);
  return {
    flush,
    refresh() {
      press.cableChanged(world.props().cableInHand?.kind ?? null);
      if (!press.holds()) {
        pending ??= last ?? (hand() === 'empty' || hand() === 'thing' ? null : middle());
        world.schedule();
      }
    },
    followPress(pointerId, start, time) {
      if (!press.grip(pointerId, start, time)) return false;
      pending = last = start;
      world.schedule();
      return true;
    },
    dispose() {
      for (const [type, listener] of Object.entries(listeners))
        canvas.removeEventListener(type, listener as EventListener);
      stopListening();
      window.removeEventListener('keydown', space, true);
      window.removeEventListener('keyup', space, true);
      window.removeEventListener('blur', leaveWindow);
      window.removeEventListener('scroll', forgetRect, { capture: true });
      window.removeEventListener('resize', forgetRect);
    },
  };
}
