import { useMemo, useRef, type RefObject } from 'react';
import type { Patched } from '../model/patched.ts';
import type { Endpoint } from '../generated/contracts';
import { scaled } from '../design/scale';
import { getSceneModules } from '../model/projectIndex';
import { coveredBy } from '../views/covering';
import { jackOf, type HandFull } from '../views/rackGesture';
import { toWorld, type Bounds, type Point } from './camera';
import type { CameraStore } from './cameraStore';
import { pickAt, type Picked } from './picking';
import { jackFinder } from './plugs';

/** A cable in hand snaps to a jack from this far off. */
const SNAP_PX = 20;

type Options = {
  root: RefObject<HTMLElement | null>;
  canvas: RefObject<HTMLElement | null>;
  store: CameraStore;
  project: Patched;
  modules: ReadonlyMap<string, Bounds>;
  hand: HandFull;
  /** Selected cables are picked before what lies under them while Shift is down. */
  hasSelectedCables: boolean;
};

/** What is under the pointer, seen as the hand sees it. */
export function usePicking({ root, canvas, store, project, modules, hand, hasSelectedCables }: Options) {
  const jacks = useMemo(() => {
    const find = jackFinder(project, modules);
    return getSceneModules(project).flatMap(({ instance, definition }) =>
      definition.ports.flatMap(({ id }) => {
        const jack = { instanceId: instance.id, portId: id },
          place = find(jack);
        return place ? [{ jack, at: place.at }] : [];
      }),
    );
  }, [project, modules]);
  const dropping = useRef(false);
  /** The place on the rack at a place in the window. */
  const onRack = (event: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    return toWorld(store.camera, { x: event.clientX - box.left, y: event.clientY - box.top });
  };
  const nearestJack = (at: Point) => {
    let nearest: { jack: Endpoint; away: number } | null = null;
    for (const { jack, at: place } of jacks) {
      const away = Math.hypot(place.x - at.x, place.y - at.y) * store.camera.scale;
      if (away < Math.min(scaled(SNAP_PX), nearest?.away ?? Infinity)) nearest = { jack, away };
    }
    return nearest?.jack ?? null;
  };
  const pick = (event: { clientX: number; clientY: number; shiftKey?: boolean }): Picked => {
    // Something dragged never goes through what lies over the rack.
    const covering =
      hand === 'cable' && dropping.current && coveredBy(root.current!, { x: event.clientX, y: event.clientY });
    if (covering) return { target: covering, element: null };
    const picked = pickAt(event.clientX, event.clientY, canvas.current!, {
      collecting: !!event.shiftKey && hasSelectedCables,
      holding: hand === 'cable',
    });
    // Something dragged goes in only right inside the ring of a jack, because a drag may end anywhere.
    if (hand !== 'cable' || dropping.current || jackOf(picked.target)) return picked;
    const jack = nearestJack(onRack(event));
    if (!jack) return picked;
    const { instanceId, portId } = jack;
    return {
      target: { on: 'jack', instanceId, id: portId },
      element: canvas.current!.querySelector(
        `[data-testid="rack-port-${CSS.escape(instanceId)}-${CSS.escape(portId)}"]`,
      ),
    };
  };
  return { jacks, dropping, pick, onRack };
}
