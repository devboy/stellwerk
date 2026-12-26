import * as THREE from 'three';
import { SPEAKERS, type Endpoint } from '../../generated/contracts.ts';
import { BACK_HOLD, holdBack, NO_BACK, outsideOf, type BackHold, type BackPointer } from '../../model/desk/backHold.ts';
import { scaled } from '../../design/scale.ts';
import type { DeskScene, DeskTarget } from '../../views/desk.ts';
import { createClickCounter, type Turn } from '../../views/rackGesture.ts';
import { PICK_SLOP_PX, SNAP_PX } from '../aim.ts';
import { pickCables, type PickCable } from '../cablePicker.ts';
import type { HoverTarget } from '../pointerInput.ts';
import { pointedDeskJack } from '../../views/deskJacks.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CameraRig } from '../cameraRig.ts';
import { backReach } from '../desk/backReach.ts';
import type { DeskOverlay } from '../desk/overlay.ts';
import { createPicker, type Picker, type PickPanel } from '../picker.ts';
import { scoped, unscoped } from '../../model/desk/ends.ts';
import { endpointOf } from '../../model/desk/wiring.ts';
import type { DeskThings } from './deskThings.ts';
import type { SpeakerJacks } from './speakerJacks.ts';
import { createThingBodies } from './thingBodies.ts';
import type { Surroundings } from './surroundings.ts';

/** A press that goes further than this is a drag. */
const DRAG_PX = 5;
/** Cables lie on panels and on each other; this much in front of one doesn't hide it. */
const DEPTH_TOLERANCE_MM = 4;

export type DeskPointerParts = {
  canvas: HTMLCanvasElement;
  rig: CameraRig;
  /** Of the rack at hand, which is in front of what is behind it. */
  picker: Picker;
  things: DeskThings;
  speakers: SpeakerJacks;
  cables: CableLayer;
  overlay: DeskOverlay;
  surroundings: Surroundings;
  desk(): DeskScene | null;
  cableInHand(): boolean;
  /** Moves the cable in hand to where the ray points, onto a jack if given. */
  aimHand(ray: THREE.Ray, jack: Endpoint | null): void;
  /** The pointer left the rack for the desk, where it is on this jack or on none. */
  leftRack(hover: HoverTarget | null): void;
  /** The camera is taken by hand. */
  cameraTaken(): void;
};

/**
 * The pointer on everything of the desk but the rack at hand, whose own business that stays. It takes an event when what
 * the pointer is on is the desk's, or a thing is in hand.
 */
export type DeskPointer = {
  /** Things stand elsewhere or are others now. World matrices must be current. */
  refresh(): void;
  /**
   * The pointer moved, or a finger came down: folds up the back it asks for. Returns whether one came up just now.
   */
  follow(at: { x: number; y: number }, ray: THREE.Ray): boolean;
  /** The jack of the desk under the pointer, to be shown like one of the rack. */
  hover(ray: THREE.Ray): HoverTarget | null;
  /**
   * A jack or plug of the desk for the press the rack is following: a plug to drag out with an empty hand, or where a
   * dragged cable could go. `snap` is the jack the cable in hand is drawn to.
   */
  under(ray: THREE.Ray, dragged: boolean): { target: DeskTarget; snap: Endpoint | null } | null;
  take(event: PointerEvent, ray: (at: { x: number; y: number }) => THREE.Ray): boolean;
  /** Moves the thing in hand to where the ray meets the desk. */
  carry(ray: THREE.Ray): void;
  /** Gives up a press that has turned out to be something else, as the first of two fingers. */
  cancel(): void;
};

type Hit = { target: DeskTarget; distance: number };

type Press = {
  pointerId: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  dragged: boolean;
  target: DeskTarget;
  turn: Turn | null;
};

export function createDeskPointer({
  canvas,
  rig,
  picker,
  things,
  speakers,
  cables,
  overlay,
  surroundings,
  desk,
  cableInHand,
  aimHand,
  leftRack,
  cameraTaken,
}: DeskPointerParts): DeskPointer {
  const others = createPicker(),
    bodies = createThingBodies(things, surroundings.studio),
    count = createClickCounter();
  let press: Press | null = null,
    /** A press on nothing at all, which the desk hears of too. */
    beside: { x: number; y: number } | null = null,
    pointing = false;
  const down = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    met = new THREE.Vector3();

  /** Where on the desk the ray points, in millimetres from the middle of the first thing. */
  const onTop = (ray: THREE.Ray) => {
    down.constant = -surroundings.layout.desk.topY;
    if (!ray.intersectPlane(down, met)) return null;
    return { x: met.x - surroundings.origin.x, z: met.z - surroundings.origin.z };
  };
  const reach = () => rig.pixelReach(scaled(PICK_SLOP_PX), canvas.clientHeight);
  /** As on the rack, with a cable in the hand it snaps to jacks from further off. */
  const jackReach = () => (cableInHand() ? rig.pixelReach(scaled(SNAP_PX), canvas.clientHeight) : reach());

  const panelTarget = (shown: DeskScene, ray: THREE.Ray): Hit | null => {
    const picked = others.pick(ray, jackReach(), cableInHand() ? 'jacks' : 'all'),
      met = (cableInHand() ? others.ring(ray) : null) ?? picked.site,
      found = met ?? picked.surface;
    if (!found) return null;
    const { thing, own } = unscoped(found.panel.instanceId),
      site = met?.site;
    // A module of another rack: its jacks take the cable in hand, and everything else there means the rack.
    if (thing !== null)
      return {
        target:
          site?.kind === 'port' && cableInHand()
            ? { on: 'jack', thing, instance: own, id: site.id }
            : { on: 'thing', thing },
        distance: found.distance,
      };
    if (site)
      return {
        target: { on: site.kind === 'port' ? 'jack' : 'control', thing: own, id: site.id },
        distance: found.distance,
      };
    return own === SPEAKERS ? null : { target: { on: 'thing', thing: own }, distance: found.distance };
  };

  /** The cables that are not the rack's at hand: those between things, and those of other racks. */
  const theirs = (shown: DeskScene) => {
    const between = new Set(shown.cables.map(({ id }) => id));
    return {
      between,
      *all(): Iterable<PickCable> {
        for (const cable of cables.pickable())
          if (between.has(cable.id) || unscoped(cable.id).thing !== null) yield cable;
      },
    };
  };
  const cableTarget = (shown: DeskScene, ray: THREE.Ray, front: number): Hit | null => {
    const { between, all } = theirs(shown),
      { plug, cable } = pickCables(
        ray,
        rig.pixelReach(1, canvas.clientHeight),
        all(),
        distance => distance > front + DEPTH_TOLERANCE_MM,
      ),
      found = plug ?? cable;
    if (!found) return null;
    const { thing } = unscoped(found.cableId);
    if (!between.has(found.cableId))
      return thing === null ? null : { target: { on: 'thing', thing }, distance: found.distance };
    return {
      target: plug ? { on: 'plug', cable: found.cableId, side: plug.side } : { on: 'cable', cable: found.cableId },
      distance: found.distance,
    };
  };

  /** What of the desk the ray meets before anything of the rack at hand. */
  const hit = (ray: THREE.Ray): Hit | null => {
    const shown = desk();
    if (!shown) return null;
    const raised = overlay.pick(ray, jackReach());
    if (raised) return raised;
    const rack = picker.pick(ray, reach(), cableInHand() ? 'jacks' : 'all'),
      own = Math.min(rack.surface?.distance ?? Infinity, rack.site?.distance ?? Infinity),
      panel = panelTarget(shown, ray),
      cable = cableTarget(shown, ray, Math.min(own, panel?.distance ?? Infinity, others.blockerDistance(ray))),
      // A jack or a knob is small and wanted; a cable goes before the face it lies on.
      found = panel && panel.target.on !== 'thing' ? panel : (cable ?? panel);
    if (found && found.target.on !== 'thing') return found.distance <= own + DEPTH_TOLERANCE_MM ? found : null;
    // Every side of a thing is that thing, also where nothing is printed; the case at hand hides what is behind it.
    const near = bodies.hit(ray, distance => reach() * distance),
      body: Hit | null = near && { target: { on: 'thing', thing: near.thing }, distance: near.distance },
      nearest = body && (!found || body.distance < found.distance) ? body : found,
      front = Math.min(own, picker.blockerDistance(ray));
    return nearest && nearest.distance <= front + DEPTH_TOLERANCE_MM ? nearest : null;
  };
  /** Whether the ray meets nothing of the rack at hand either. */
  const free = (ray: THREE.Ray) => !picker.surfaces(ray).length && picker.blockerDistance(ray) === Infinity;

  /** The thing whose body the pointer is on, as the desk was last told. */
  let named: string | null = null;
  const hoverOf = (target: DeskTarget | undefined): HoverTarget | null => {
    const shown = desk(),
      jack = shown && target ? pointedDeskJack(shown, target) : null;
    return jack && { instanceId: jack.instanceId, site: { kind: 'port', id: jack.portId } };
  };
  const point = (target: DeskTarget | null) => {
    const thing = target?.on === 'thing' ? target.thing : null;
    if (thing !== named) desk()?.onPointThing((named = thing));
    if (!target && !pointing) return;
    pointing = !!target;
    if (target) leftRack(hoverOf(target));
  };
  let back: BackHold = NO_BACK,
    held = false,
    wait: number | undefined,
    /** A finger that only raised a back has not clicked anything. */
    onlyRaised = false;
  const projected = new THREE.Vector3();
  const tell = (next: BackHold) => {
    const came = next.up !== back.up;
    back = next;
    if (came) desk()?.onRaiseBack(next.up);
    return came && next.up !== null;
  };
  const lower = () => {
    window.clearTimeout(wait);
    tell(NO_BACK);
  };
  const follow = (at: { x: number; y: number }, ray: THREE.Ray): boolean => {
    const shown = desk();
    if (!shown || shown.inHand) return false;
    const holds = cableInHand();
    // A cable that is plugged in or put back lets the back down.
    if (held && !holds) lower();
    held = holds;
    // Only a cable in the hand asks for a back.
    if (!holds) return false;
    const bounds = canvas.getBoundingClientRect(),
      toScreen = (point: THREE.Vector3) => {
        projected.copy(point).applyMatrix4(overlay.object.matrixWorld).project(rig.camera);
        return {
          x: bounds.left + ((projected.x + 1) / 2) * bounds.width,
          y: bounds.top + ((1 - projected.y) / 2) * bounds.height,
        };
      };
    const reaches = shown.things.flatMap(thing => (thing.kind === 'gear' ? [backReach(thing, toScreen)] : []));
    const found = hit(ray)?.target,
      up = reaches.find(({ thing }) => thing === back.up);
    const over = (): BackPointer['over'] => {
      // The back stands in front of all that is behind it.
      if (up && !outsideOf(up.plate, at)) return { thing: up.thing };
      if (found && 'thing' in found && found.thing !== SPEAKERS) return { thing: found.thing };
      const rack = picker.pick(ray, reach(), 'jacks');
      return rack.site ? 'jack' : rack.surface ? 'rack' : null;
    };
    const came = tell(holdBack(back, reaches, { at, over: over() }, performance.now()));
    window.clearTimeout(wait);
    if (back.outside !== null) {
      // The pointer may rest from here on.
      const resting = ray.clone();
      wait = window.setTimeout(() => follow(at, resting), back.outside + BACK_HOLD.outsideMs - performance.now() + 1);
    }
    return came;
  };

  const jackOf = (shown: DeskScene, target: DeskTarget) =>
    target.on === 'jack' ? endpointOf({ ...target, port: target.id }, shown.atHand) : null;

  const release = () => {
    if (press && canvas.hasPointerCapture(press.pointerId)) canvas.releasePointerCapture(press.pointerId);
    press = null;
  };

  return {
    follow(at, ray) {
      // While the view is turned, what the pointer is on changes without it having gone anywhere.
      if (press?.dragged) return false;
      const came = follow(at, ray);
      onlyRaised = came;
      return came;
    },
    hover: ray => hoverOf(hit(ray)?.target),
    under(ray, dragged) {
      const shown = desk();
      if (!shown) return null;
      const found = hit(ray);
      if (dragged) point(found?.target ?? null);
      if (!found) return null;
      const { target } = found;
      if (target.on !== 'plug' && !(dragged && target.on === 'jack')) return null;
      return { target, snap: jackOf(shown, target) };
    },
    refresh() {
      if (held && !cableInHand()) {
        held = false;
        lower();
      }
      const shown = desk(),
        hand = things.hand(),
        panels: PickPanel[] = [];
      for (const { id, kind, unit } of shown ? things.standing() : []) {
        if (unit === hand) continue;
        for (const panel of unit.panels.values())
          panels.push(kind === 'rack' ? { ...panel, instanceId: scoped(id!, panel.instanceId) } : panel);
      }
      if (shown) panels.push(...speakers.panels());
      others.setPanels(panels);
      // What the rack at hand hides of the others is hidden from the pointer too.
      others.setBlockers(shown ? things.standing().flatMap(({ unit }) => unit.blockers()) : []);
      bodies.refresh();
    },
    cancel() {
      press?.turn?.cancel();
      release();
    },
    carry(ray) {
      const wanted = onTop(ray);
      if (wanted) desk()?.onAimThing(wanted);
    },
    take(event, rayAt) {
      const shown = desk();
      // With a thing in the hand every press is the rack's, which carries it as it carries modules.
      if (!shown || shown.inHand) return false;
      const at = { x: event.clientX, y: event.clientY };
      switch (event.type) {
        case 'pointerdown': {
          if (event.button !== 0 || !event.isPrimary) return false;
          const ray = rayAt(at),
            found = hit(ray);
          beside = !found && free(ray) ? at : null;
          if (!found || found.target.on === 'plug') return false;
          canvas.setPointerCapture(event.pointerId);
          press = {
            pointerId: event.pointerId,
            ...at,
            lastX: at.x,
            lastY: at.y,
            dragged: false,
            target: found.target,
            turn: shown.deskTurnOf(found.target),
          };
          return true;
        }
        case 'pointermove': {
          if (press) {
            if (event.pointerId !== press.pointerId) return true;
            press.dragged ||= Math.hypot(at.x - press.x, at.y - press.y) > DRAG_PX;
            if (!press.dragged) return true;
            if (press.turn) press.turn.by(at.x - press.x, at.y - press.y);
            else {
              cameraTaken();
              rig.orbit(at.x - press.lastX, at.y - press.lastY, canvas.clientHeight);
            }
            press.lastX = at.x;
            press.lastY = at.y;
            return true;
          }
          if (event.buttons) return false;
          const ray = rayAt(at),
            found = hit(ray);
          point(found?.target ?? null);
          if (!found) return false;
          if (cableInHand()) aimHand(ray, jackOf(shown, found.target));
          // As on the rack: over a body the cursor is the plain one, over what is clicked at a point the hand.
          const plain = found.target.on === 'thing' || (cableInHand() && found.target.on !== 'jack');
          canvas.style.cursor = plain ? 'default' : 'pointer';
          return true;
        }
        case 'pointerup': {
          if (!press) {
            if (beside && Math.hypot(at.x - beside.x, at.y - beside.y) <= DRAG_PX)
              shown.onDeskClick({ on: 'desk' }, event.shiftKey);
            beside = null;
            return false;
          }
          if (event.pointerId !== press.pointerId) return true;
          const raising = event.pointerType === 'touch' && onlyRaised && press.target.on === 'thing';
          if (!press.dragged && !raising) {
            const second = count(at, event.timeStamp, 'empty') === 'second' && !event.shiftKey;
            if (second && press.target.on === 'thing') shown.onLookAt(press.target.thing);
            else shown.onDeskClick(press.target, event.shiftKey);
          }
          press.turn?.[press.dragged ? 'end' : 'cancel']();
          release();
          return true;
        }
        case 'pointercancel':
          if (!press) return false;
          press.turn?.cancel();
          release();
          return true;
        case 'pointerleave':
          // Over what lies on the picture the pointer is still where it was; a back that is up stays.
          if (!press) point(null);
          return false;
        default:
          return false;
      }
    },
  };
}
