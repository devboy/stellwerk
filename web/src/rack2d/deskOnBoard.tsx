/** What the desk adds to the rack's flat view: what a press does there, what floats beside it, and where it stays. */
import { useLayoutEffect, useRef } from 'react';
import type { DeskScene } from '../views/desk';
import type { RackTarget } from '../views/rackGesture';
import type { SceneProps } from '../views/scene';
import type { Board } from './board';
import type { Bounds, Point } from './camera';
import type { CameraStore } from './cameraStore';
import { ThingGrip, type Floating } from './DeskOverlays';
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

/** Where the grip, the menu and the + belong on the board. */
export function floatingOnDesk(board: Board | null, layout: RackLayout, { desk, plus, plusAt, deskMenu }: SceneProps) {
  const items: Floating[] = [];
  if (board && desk) {
    const things = board.layout.things!,
      chosen = desk.selectedThing && !desk.inHand ? things.get(desk.selectedThing) : undefined,
      cable = desk.selectedCable ? desk.cables.find(({ id }) => id === desk.selectedCable) : undefined;
    if (chosen) {
      const at = { x: chosen.x + chosen.width / 2, y: chosen.y };
      items.push({ key: 'grip', at, hang: 'above', content: <ThingGrip desk={desk} thing={desk.selectedThing!} /> });
      if (deskMenu)
        items.push({
          key: 'menu',
          at: { x: chosen.x + chosen.width, y: chosen.y },
          otherSide: { x: chosen.x, y: chosen.y },
          hang: 'beside',
          content: deskMenu,
        });
    } else if (cable && deskMenu) {
      const ends = [cable.from, cable.to].flatMap(({ thing }) => things.get(thing) ?? []),
        mean = (of: (bounds: Bounds) => number) => ends.reduce((sum, bounds) => sum + of(bounds), 0) / ends.length;
      const at = { x: mean(({ x, width }) => x + width / 2), y: mean(({ y, height }) => y + height / 2) };
      items.push({ key: 'menu', at, hang: 'middle', content: deskMenu });
    }
  }
  if (plus && plusAt) {
    // The flat picture is wider than the case itself, so the + stands clear of everything that is drawn of a rack alone.
    const { caseBounds, content } = layout,
      at = board
        ? { x: board.desk.x + plusAt.x, y: board.desk.y + plusAt.z }
        : {
            x: Math.max(caseBounds.x + caseBounds.width / 2 + plusAt.x, content.x + content.width + PLUS_CLEAR_MM),
            y: caseBounds.y + caseBounds.height / 2,
          };
    items.push({ key: 'plus', at, hang: 'middle', content: plus });
  }
  return items;
}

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
