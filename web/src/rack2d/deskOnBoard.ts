/** What the desk adds to the rack's flat view: what a press does there, where things float by it, and where it stays. */
import { useLayoutEffect, useRef } from 'react';
import type { DeskCableView, DeskScene } from '../views/desk';
import type { RackTarget } from '../views/rackGesture';
import type { SceneProps } from '../views/scene';
import type { Board, JoinedDesk } from './board';
import type { Bounds, Point } from './camera';
import type { CameraStore } from './cameraStore';
import { cableEnds, isLoose } from './looseEnds';
import { pluggedCables } from './plugs';
import type { RackLayout } from './rackLayout';

/** Between the flat picture of a rack alone and the + beside it. */
const PLUS_CLEAR_MM = 40;

/** What a press can do: the rack's own, and with a desk also what is done beside it. */
export function handlersOf(props: SceneProps) {
  const { desk } = props;
  if (!desk) return props;
  return {
    ...props,
    onDeskClick: desk.onDeskClick,
    turnOf: (target: RackTarget) => (target.on === 'desk' ? desk.deskTurnOf(target.at) : props.turnOf(target)),
    onClear() {
      props.onClear();
      desk.onDeskClick({ on: 'desk' }, false);
    },
  };
}

/** Where on the board the desk has something floating: beside the chosen thing, at its selected cable, and the +. */
export type DeskPlaces = {
  thing: Bounds | null;
  plus: Point | null;
  cable: Record<'from' | 'to', { at: Point; fan: number }> | undefined;
  /** The names of the things, which nothing should be put on. */
  names: readonly Bounds[];
};

export function deskPlaces(
  board: Board | null,
  joined: JoinedDesk | null,
  layout: RackLayout,
  { desk, plusAt }: SceneProps,
): DeskPlaces {
  const things = board?.layout.things,
    // While a thing is in the hand the view from above is all there is.
    chosen = desk && !desk.inHand ? desk.selectedThing : null,
    selected = desk && !desk.inHand ? desk.cables.find(({ id }) => id === desk.selectedCable) : undefined;
  const cable = selected && joined && things ? cableOnBoard(selected, desk!.cables, joined, things) : undefined;
  let plus: Point | null = null;
  if (plusAt && board) plus = { x: board.desk.x + plusAt.x, y: board.desk.y + plusAt.z };
  else if (plusAt) {
    // The flat picture is wider than the case itself, so the + stands clear of everything that is drawn of a rack alone.
    const { caseBounds, content } = layout;
    plus = {
      x: Math.max(caseBounds.x + caseBounds.width / 2 + plusAt.x, content.x + content.width + PLUS_CLEAR_MM),
      y: caseBounds.y + caseBounds.height / 2,
    };
  }
  return { thing: (chosen && things?.get(chosen)) || null, plus, cable, names: things ? [...things.values()] : [] };
}

/** The two ends of a cable between things, also of one that lost a jack. */
function cableOnBoard(
  cable: DeskCableView,
  all: readonly DeskCableView[],
  joined: JoinedDesk,
  things: ReadonlyMap<string, Bounds>,
): DeskPlaces['cable'] {
  if (isLoose(cable)) {
    const ends = cableEnds(cable, joined, things, all.filter(isLoose).indexOf(cable));
    return ends ? { from: { ...ends[0], fan: 0 }, to: { ...ends[1], fan: 0 } } : undefined;
  }
  const connections = [{ id: cable.id, from: joined.endpoint(cable.from), to: joined.endpoint(cable.to) }];
  return pluggedCables({ ...joined.project, patch: { paths: [], connections } }, joined.modules)[0];
}

/** The speakers' plates say themselves what they are. */
export const namedThings = (desk: DeskScene, { layout }: Board, rulers: boolean) =>
  desk.things.map(({ id, name }) => ({ name, bounds: layout.things!.get(id)!, ruled: rulers && id === desk.atHand }));

/** The picture's origin lies on the rack at hand. When another rack is taken, the camera moves along, so nothing jumps. */
export function useStayingPut(
  store: CameraStore,
  content: Bounds,
  origin: Point | undefined,
  atHand: string | undefined,
) {
  const before = useRef<{ atHand: string; origin: Point } | null>(null);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = origin && atHand !== undefined ? { atHand, origin } : null;
    if (!was || !origin || was.atHand === atHand) return;
    const { camera } = store;
    // The new picture's limits hold the camera, not the old one's.
    store.setStage({ content, view: store.stage.view });
    store.jumpTo({
      ...camera,
      x: camera.x + (was.origin.x - origin.x) * camera.scale,
      y: camera.y + (was.origin.y - origin.y) * camera.scale,
    });
    store.flush();
  }, [store, origin, atHand]);
}
