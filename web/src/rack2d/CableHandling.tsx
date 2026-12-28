import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { Patched } from '../model/patched.ts';
import type { Connection, Endpoint } from '../generated/contracts';
import { continues, heldCable, savedCable, type CableInHand, type CableSide } from '../model/cableInHand';
import type { Rope } from '../hardware/rope';
import { equalEndpoints } from '../model/projectIndex';
import { jackStack } from '../model/stacks';
import { landCable } from './cableLanding';
import { own, Plug } from './cables';
import { toWorld, type Bounds, type Point } from './camera';
import type { CameraStore } from './cameraStore';
import { dropRope, holdRope, ropePoints, type HeldRope } from './heldRope';
import { jackFinder, onStack, stationaryPlug } from './plugs';

type Props = {
  project: Patched;
  modules: ReadonlyMap<string, Bounds>;
  /** Where the pointer is on the canvas. */
  pointer: RefObject<Point>;
  /** The jack under the pointer. The plug in hand snaps to it. */
  over: Endpoint | null;
  store: CameraStore;
  animated: boolean;
  /** Goes up with every click that missed a jack. */
  missedJack: number;
};

/** What is left of a cable at the moment it leaves the hand. */
type Released = { rope: Rope; cable: SVGGElement };

const LOOSE_PLUG_MM = 3.1;
const HELD_SHADOW = { x: 1.2, y: 2.4 };

/** The place a plug takes in this jack: its own if it was pulled out of there, otherwise on top. */
function levelIn(project: Patched, jack: Endpoint, hand: CableInHand) {
  const stack = jackStack(project, jack),
    own = hand.kind === 'replug' ? stack.findIndex(({ id }) => id === hand.cableId) : -1;
  return own < 0 ? stack.length : own;
}

/** The cable the user is handling: one plug in its jack, the other at the pointer, and the cable swinging between them. */
function HeldCable({
  project,
  modules,
  hand,
  pointer,
  over,
  store,
  animated,
  missedJack,
  released,
}: Props & { hand: CableInHand; released: RefObject<Released | null> }) {
  const whole = useRef<SVGGElement>(null),
    group = useRef<SVGGElement>(null),
    loosePlug = useRef<SVGGElement>(null),
    hangingPlug = useRef<SVGGElement>(null);
  const plug = useMemo(() => stationaryPlug(project, modules, hand), [project, modules, hand]);
  const colour = heldCable(project, hand)?.color || '#e3a85c';
  const overId = over && `${over.instanceId} ${over.portId}`;
  const socket = useRef<Point | null>(null);
  socket.current = useMemo(() => {
    const jack = over && jackFinder(project, modules)(over);
    return jack && onStack(jack.at, levelIn(project, over, hand));
  }, [project, modules, hand, overId]);

  const held = useRef<HeldRope | null>(null);
  // Layout effects, so that the last frame is cancelled before the lines it draws are gone.
  useLayoutEffect(() => {
    if (!plug && hand.kind !== 'loose') return;
    const rope = (held.current = holdRope({
      from: plug?.at ?? null,
      hanging: hangingPlug.current,
      swings: animated,
      looseEnd: () => socket.current ?? toWorld(store.camera, pointer.current),
      drawing: { lines: group.current!.querySelectorAll('path'), loosePlug: loosePlug.current! },
    }));
    const stopFollowing = store.onFrame(rope.wake);
    window.addEventListener('pointermove', rope.wake, { passive: true });
    return () => {
      rope.stop();
      stopFollowing();
      window.removeEventListener('pointermove', rope.wake);
    };
  }, [plug, hand.kind, store, pointer, animated]);
  useLayoutEffect(() => held.current?.wake(), [overId]);
  const missedBefore = useRef(missedJack);
  useLayoutEffect(() => {
    if (missedJack > missedBefore.current) held.current?.nudge();
    missedBefore.current = missedJack;
  }, [missedJack]);

  useLayoutEffect(() => {
    const cable = whole.current;
    return () => {
      released.current = cable && held.current && { rope: held.current.rope, cable };
    };
  }, [released]);

  if (!plug && hand.kind !== 'loose') return null;
  const radius = plug?.radius ?? LOOSE_PLUG_MM;
  return (
    <g ref={whole} className="rack2d-held-cable" style={own(colour)} aria-hidden="true">
      <g ref={group} className="rack2d-rope">
        <path className="rack2d-cable-shadow" transform={`translate(${HELD_SHADOW.x} ${HELD_SHADOW.y})`} />
        <path className="rack2d-cable-edge" />
        <path className="rack2d-cable" style={{ stroke: colour }} />
      </g>
      {plug ? (
        <Plug {...plug} colour={colour} />
      ) : (
        <g ref={hangingPlug}>
          <Plug at={{ x: 0, y: 0 }} radius={radius} level={0} count={1} colour={colour} />
        </g>
      )}
      <g ref={loosePlug}>
        <Plug at={{ x: 0, y: 0 }} radius={radius} level={0} count={1} colour={colour} />
      </g>
    </g>
  );
}

/** What the cable in hand was taken from: the cables there were, and the jack its other end is in. */
type Taken = { hand: CableInHand; saved: readonly Connection[]; plugged: Endpoint | null };

/** The cable in hand once it is saved; a pulled one that is still there, only once its loose end is somewhere else. */
function pluggedIn({ hand, saved: before, plugged }: Taken, now: readonly Connection[]): Connection | null {
  const cable = savedCable(before, now, hand, plugged);
  if (!cable || hand.kind !== 'replug' || cable.id !== hand.cableId) return cable;
  const old = before.find(({ id }) => id === cable.id);
  return old && !equalEndpoints(cable[hand.side], old[hand.side]) ? cable : null;
}

/** Hands the released shape over to the cable that is drawn in the rack from now on. */
function land({ rope }: Released, cable: Connection, plugged: Endpoint, scene: Element) {
  const id = CSS.escape(cable.id),
    line = scene.querySelector(`[data-connection-id="${id}"]`);
  const plug = (side: CableSide) => scene.querySelector(`[data-plug][data-cable-id="${id}"][data-side="${side}"]`);
  const shadow = line?.querySelector<SVGPathElement>('.rack2d-cable-shadow'),
    from = plug('from'),
    to = plug('to');
  if (!line || !shadow || !from || !to) return;
  const points = ropePoints(rope);
  landCable({
    hung: equalEndpoints(cable.from, plugged) ? points : points.reverse(),
    shadow: HELD_SHADOW,
    lines: {
      all: [...line.querySelectorAll<SVGPathElement>('.rack2d-cable-shadow, .rack2d-cable-edge, .rack2d-cable')],
      shadow,
    },
    plugs: { from, to },
  });
}

/** Shows the cable in hand, and what becomes of it: it sinks into place, goes back to its jack, or falls. */
export function CableHandling({
  hand,
  saved,
  farEnd,
  ...props
}: Props & {
  hand: CableInHand | null;
  /** Every cable there is, those between things too. */
  saved: readonly Connection[];
  /** The jack on the desk the other end is in, if the hand itself doesn't say. */
  farEnd: Endpoint | null;
}) {
  const { project, animated } = props;
  const floor = useRef<SVGGElement>(null),
    released = useRef<Released | null>(null);
  const taken = useRef<Taken | null>(null);
  // The cable may already be saved while the hand still holds it.
  const same = (hand: CableInHand) => !!taken.current && continues(taken.current.hand, hand),
    holds = hand && !(same(hand) && pluggedIn(taken.current!, saved)) ? hand : null;
  useLayoutEffect(() => {
    if (!hand) return;
    const plugged = heldCable(project, hand)?.plugged ?? farEnd;
    // What was there when it was taken stays, also while the view describes the same cable anew.
    if (same(hand)) Object.assign(taken.current!, { hand, plugged });
    else taken.current = { hand, saved, plugged };
  }, [hand, farEnd?.instanceId, farEnd?.portId]);
  useLayoutEffect(() => {
    const cable = released.current,
      ground = floor.current;
    released.current = null;
    if (holds || !cable || !ground || !animated || !taken.current) return;
    const { hand: last, saved: before, plugged } = taken.current,
      // A pulled one that is back where it was sinks into place as well.
      placed = savedCable(before, saved, last, plugged);
    if (placed && plugged) land(cable, placed, plugged, ground.ownerSVGElement!);
    else dropRope(cable.rope, cable.cable, ground);
  }, [holds]);
  // After the above has read it: the next cable is taken anew, also from the same jack.
  useLayoutEffect(() => {
    if (!hand) taken.current = null;
  }, [hand]);
  return (
    <>
      {holds && <HeldCable {...props} hand={holds} released={released} />}
      <g ref={floor} aria-hidden="true" />
    </>
  );
}
