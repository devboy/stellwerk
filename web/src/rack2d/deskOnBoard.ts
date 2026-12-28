/** What the desk adds to the rack's flat view: what a press does there, where things float by it, and where it stays. */
import { useLayoutEffect, useRef } from 'react';
import type { DeskCableView, DeskScene } from '../views/desk';
import type { SceneProps } from '../views/scene';
import type { Board, JoinedDesk } from './board.ts';
import type { Bounds, Point } from './camera';
import type { CameraStore } from './cameraStore';
import { cableEnds, isLoose } from './looseEnds';
import { pluggedCables } from './plugs';
import type { Plus } from './plusBeside';

export type DeskPlaces = {
  thing: Bounds | null;
  thingId: string | null;
  plus: Plus | null;
  cable: ({ id: string } & Record<'from' | 'to', { at: Point; fan: number }>) | undefined;
  /** The names of the things, which nothing should be put on. */
  names: readonly Bounds[];
};

export function deskPlaces(
  board: Board | null,
  joined: JoinedDesk | null,
  /** Where the picture has its +, while there is one. */
  plus: Plus,
  { desk, plusAt }: SceneProps,
): DeskPlaces {
  const things = board?.layout.things,
    // While a thing is in the hand the view from above is all there is.
    chosen = desk && !desk.inHand ? desk.selectedThing : null,
    selected = desk && !desk.inHand ? desk.cables.find(({ id }) => id === desk.selectedCable) : undefined;
  const cable = selected && joined && things ? cableOnBoard(selected, desk!.cables, joined, things) : undefined;
  return {
    thing: (chosen && things?.get(chosen)) || null,
    thingId: chosen,
    plus: plusAt ? plus : null,
    cable,
    names: things ? [...things.values()] : [],
  };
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
    return ends ? { id: cable.id, from: { ...ends[0], fan: 0 }, to: { ...ends[1], fan: 0 } } : undefined;
  }
  const connections = [{ id: cable.id, from: joined.endpoint(cable.from), to: joined.endpoint(cable.to) }];
  const [plugged] = pluggedCables({ ...joined.project, patch: { paths: [], connections } }, joined.modules);
  return plugged && { id: cable.id, from: plugged.from, to: plugged.to };
}

/** The speakers' plates say themselves what they are. */
export const namedThings = (desk: DeskScene, { layout }: Board, rulers: boolean) =>
  desk.things.map(({ id, name }) => ({ name, bounds: layout.things!.get(id)!, ruled: rulers && id === desk.atHand }));

/** The picture's origin lies on the rack at hand. When another rack is taken, the camera moves along, so nothing jumps. */
export function useStayingPut(
  store: CameraStore,
  content: Bounds,
  origin: Point | undefined,
  /** Null on a desk without a rack at hand, undefined without a desk. */
  atHand: string | null | undefined,
  /** Called before the picture moves because the first rack has come or the last one gone. */
  beforeMoving: (rackGone: boolean) => void,
) {
  const before = useRef<{ atHand: string | null; origin: Point } | null>(null);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = origin && atHand !== undefined ? { atHand, origin } : null;
    if (!was || !origin || was.atHand === atHand) return;
    if (was.atHand === null || atHand === null) beforeMoving(atHand === null);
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
