import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { frame, heldBack, type Bounds, type Camera, type Insets, type Size } from './camera';
import { watchCovering } from '../views/covered';
import { cameraFraming, coveredStage, openBelow } from './cameraFraming';
import { CameraStore } from './cameraStore';
import type { FlatStage } from './focusStage';
import type { CameraRequest } from '../views/scene';
import type { RackLayout } from './rackLayout';
import { useCameraRequests } from './useCameraRequests';

const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

/** The view outlives the canvas, which is taken down while the 3D view covers it. */
let lastView: {
  projectName: string;
  camera: Camera;
  size: Size;
  fitted: Camera | null;
  beforeFocus: Camera | null;
  focusedId: string | null;
} | null = null;

/** The canvas that is there right now, for a view that takes over from it. */
let shown: CameraStore | null = null;
export const flatViewNow = () => shown && { camera: shown.destination, size: shown.stage.view };

export type RackCamera = {
  store: CameraStore;
  /** The scale after the last movement ended, for detail that is too costly to change on every frame. */
  settledScale: number;
  /** Brings something into view that got the keyboard focus. */
  reveal(bounds: Bounds): void;
};

export function useRackCamera(
  canvas: RefObject<HTMLElement | null>,
  layout: RackLayout,
  projectName: string,
  animated: boolean,
  stageOf: (view: Size) => FlatStage | null,
  focusedId: string | null,
  request?: CameraRequest,
): RackCamera {
  // The rack is kept clear of the bars, of sheets and of the bottom line.
  const [store] = useState(() => new CameraStore(() => coveredStage(canvas.current!)));
  const subscribeSettled = useCallback((listener: () => void) => store.onSettle(listener), [store]);
  const settledScale = useSyncExternalStore(subscribeSettled, () => store.settled.scale);
  useEffect(() => watchCovering(() => store.coverChanged()), [store]);
  const latest = useRef(layout);
  latest.current = layout;
  /** The camera that last showed the whole rack. While it is still the current one, a new window size fits the rack again. */
  const fitted = useRef<Camera | null>(null);
  /** Where the camera was before a module was focused, and which one is. */
  const beforeFocus = useRef(lastView?.beforeFocus ?? null),
    focusedNow = useRef(lastView?.focusedId ?? null);
  const framing = cameraFraming(store, canvas, latest, animated);
  const stageNow = useRef(stageOf);
  stageNow.current = stageOf;
  /** Holds the camera to the module in focus, if there is one. Returns the camera that shows it. */
  const holdFocus = () => {
    const { view } = store.stage,
      stage = focusedNow.current ? stageNow.current(view) : null,
      // The stage of the focus is composed as a whole, wherever in the rack its module is.
      shot = stage && { camera: frame(stage.bounds, view, NO_INSETS), face: stage.places.get(stage.id)! };
    store.setFocus(shot);
    return shot && shot.camera;
  };

  useLayoutEffect(() => {
    const element = canvas.current!;
    let corner = element.getBoundingClientRect(),
      windowSize = `${innerWidth}x${innerHeight}`;
    const measure = () => {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const size = { width: box.width, height: box.height },
        windowNow = `${innerWidth}x${innerHeight}`;
      const { camera } = store,
        resized = windowNow !== windowSize,
        before = resized ? store.limits : null;
      store.setStage({ content: latest.current.content, view: size });
      const resizedFocus = resized && store.stage.focus ? holdFocus() : null;
      // A bar that comes or goes above the canvas must not move the rack on screen.
      const still = { ...camera, x: camera.x + corner.left - box.left, y: camera.y + corner.top - box.top };
      if (resizedFocus) store.jumpTo(resizedFocus);
      else if (resized && fitted.current && sameCamera(fitted.current, camera))
        store.jumpTo((fitted.current = framing.whole()));
      else if (before) store.jumpTo(heldBack(still, store.limits, camera, before));
      else if (box.left !== corner.left || box.top !== corner.top) store.jumpTo(still);
      corner = box;
      windowSize = windowNow;
      store.flush();
    };
    measure();
    const known = lastView?.projectName === projectName ? lastView : null;
    if (known && known.size.width === corner.width && known.size.height === corner.height) {
      fitted.current = known.fitted;
      store.jumpTo(known.camera);
      holdFocus();
    } else {
      store.jumpTo((fitted.current = framing.whole()));
      const home = holdFocus();
      if (home) store.jumpTo(home);
    }
    store.flush();
    shown = store;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (shown === store) shown = null;
      const { width, height } = store.stage.view;
      lastView = {
        projectName,
        camera: store.camera,
        size: { width, height },
        fitted: fitted.current,
        beforeFocus: beforeFocus.current,
        focusedId: focusedNow.current,
      };
      store.dispose();
    };
  }, [store, projectName]);

  useEffect(() => store.setStage({ content: layout.content, view: store.stage.view }), [store, layout]);

  useCameraRequests(store, framing, latest, fitted, animated, request);
  useFocusFlight(store, holdFocus, focusedId, animated, beforeFocus, focusedNow);
  return {
    store,
    settledScale,
    reveal(bounds) {
      const {
          camera,
          stage: { view },
        } = store,
        x = bounds.x * camera.scale + camera.x,
        y = bounds.y * camera.scale + camera.y;
      const width = bounds.width * camera.scale,
        height = bounds.height * camera.scale;
      if (x + width > 0 && x < view.width && y + height > openBelow(store.limits) && y < view.height) return;
      const at = { x: view.width / 2, y: view.height / 2 };
      framing.fly({
        ...camera,
        x: at.x - (bounds.x + bounds.width / 2) * camera.scale,
        y: at.y - (bounds.y + bounds.height / 2) * camera.scale,
      });
    },
  };
}

function sameCamera(a: Camera, b: Camera) {
  return Math.abs(a.scale / b.scale - 1) < 1e-3 && Math.abs(a.x - b.x) < 1.5 && Math.abs(a.y - b.y) < 1.5;
}

/** Flies to the stage of a focused module and back to where the camera was before. */
function useFocusFlight(
  store: CameraStore,
  holdFocus: () => Camera | null,
  focusedId: string | null,
  animated: boolean,
  beforeFocus: RefObject<Camera | null>,
  focusedNow: RefObject<string | null>,
) {
  useEffect(() => {
    if (focusedId === focusedNow.current) return;
    focusedNow.current = focusedId;
    const home = holdFocus();
    if (home) {
      beforeFocus.current ??= store.destination;
      store.flyTo(home, animated);
    } else if (beforeFocus.current) {
      const back = beforeFocus.current;
      beforeFocus.current = null;
      store.flyTo(back, animated);
    }
  }, [focusedId]);
}
