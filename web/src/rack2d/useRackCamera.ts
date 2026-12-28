import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import {
  frame,
  heldBack,
  inSight,
  keepInView,
  movedInto,
  sameCamera,
  toWorld,
  scaleRange,
  withinRange,
  type Bounds,
  type Camera,
  type Insets,
  type Size,
} from './camera';
import { SPEAKERS } from '../generated/contracts';
import { watchCovering } from '../views/covered';
import { cameraFraming, coveredStage, measureStage, openBelow, type Framed } from './cameraFraming';
import { createRoomMaker, sameMeasures } from '../views/makingRoom';
import { CameraStore } from './cameraStore';
import type { FlatStage } from './focusStage';
import type { CameraRequest } from '../views/scene';
import { union, type RackLayout } from './rackLayout';
import { useCameraRequests } from './useCameraRequests';

const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

type View = {
  camera: Camera;
  size: Size;
  framed: Framed | null;
  beforeFocus: Camera | null;
  focusedId: string | null;
  /** It was a desk without a rack, whose picture is counted from another origin than one with a rack. */
  rackless: boolean;
};
/**
 * How each rack or desk was last looked at, until the page is left. A view outlives the canvas, which is taken down while
 * the 3D view covers it and while another rack is shown.
 */
const views = new Map<string, View>();

/** The canvas that is there right now, for a view that takes over from it. */
let shown: CameraStore | null = null;
export const flatViewNow = () => shown && { camera: shown.destination, size: shown.stage.view };

export type RackCamera = {
  store: CameraStore;
  /** The scale after the last movement ended, for detail that is too costly to change on every frame. */
  settledScale: number;
  /** Brings something into view that got the keyboard focus. */
  reveal(bounds: Bounds): void;
  /** Widens the view until it shows this too, because the user asks for it. */
  takeIn(bounds: Bounds): void;
  beforeMoving(rackGone: boolean): void;
};

export function useRackCamera(
  canvas: RefObject<HTMLElement | null>,
  layout: RackLayout,
  opened: string,
  /** The picture is of a desk without a rack. */
  rackless: boolean,
  animated: boolean,
  stageOf: (view: Size) => FlatStage | null,
  focusedId: string | null,
  /** The device looked at closely. */
  closeUp: string | null,
  /**
   * A cable is in the hand, which is being aimed: the view stays exactly as it is, whatever comes or goes. Only the user
   * moves it. What has changed meanwhile is framed once the cable is down.
   */
  holding: boolean,
  request: CameraRequest | undefined,
  /** False while the other view is asked for: the movement to it starts from what is seen, which has to stay put. */
  asked: boolean,
): RackCamera {
  // The rack is kept clear of the bars, of sheets and of the bottom line.
  const [store] = useState(() => new CameraStore(() => measureStage(canvas.current!)));
  const subscribeSettled = useCallback((listener: () => void) => store.onSettle(listener), [store]);
  const settledScale = useSyncExternalStore(subscribeSettled, () => store.settled.scale);
  const latest = useRef(layout);
  latest.current = layout;
  const drawnRackless = useRef(rackless);
  /** What the camera was last put around. While it is still there, a new window size or a new panel frames it again. */
  const framed = useRef<Framed | null>(null);
  /** What lay over the canvas when the camera was last placed. */
  const covered = useRef(NO_INSETS);
  const makeRoom = useRoomMaker(store);
  /** Where the camera was before a module was focused, and which one is. */
  const beforeFocus = useRef(views.get(opened)?.beforeFocus ?? null),
    focusedNow = useRef(views.get(opened)?.focusedId ?? null);
  const framing = cameraFraming(store, canvas, latest, animated);
  const stageNow = useRef(stageOf);
  stageNow.current = stageOf;
  const holdingNow = useRef(holding);
  holdingNow.current = holding;
  /** Holds the camera to the module in focus, if there is one. Returns the camera that shows it. */
  const holdFocus = () => {
    const { view } = store.stage,
      stage = focusedNow.current ? stageNow.current(view) : null,
      // The stage of the focus is composed as a whole, wherever in the rack its module is.
      shot = stage && { camera: frame(stage.bounds, view, NO_INSETS), face: stage.places.get(stage.id)! };
    store.setFocus(shot);
    return shot && shot.camera;
  };

  /** Where a camera belongs now that something else lies over the canvas. */
  const moved = (camera: Camera, was: Insets, now: Insets) => {
    if (!framed.current || !sameCamera(framed.current.camera, camera)) return makeRoom(camera, was, now);
    framed.current = framing.shot(framed.current.instanceIds);
    return framed.current.camera;
  };
  const onCover = () => {
    // What has the picture to itself for a while, as photo mode does, leaves the plan where it was.
    if (canvas.current!.closest('[data-exclusive]')) return;
    // What covers the other view is no matter of this one; it is looked at again on the way back.
    if (!asked) return;
    if (holdingNow.current) return store.coverChanged();
    const was = covered.current,
      now = coveredStage(canvas.current!);
    covered.current = now;
    store.coverChanged();
    if (!store.stage.view.width || sameMeasures(was, now)) return;
    // In focus the module keeps its place, and what there is to go back to moves.
    if (!focusedNow.current) store.flyTo(moved(store.destination, was, now), animated);
    else if (beforeFocus.current) beforeFocus.current = moved(beforeFocus.current, was, now);
  };
  const coverNow = useRef(onCover);
  coverNow.current = onCover;
  useEffect(() => watchCovering(() => coverNow.current()), []);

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
      else if (resized && framed.current && sameCamera(framed.current.camera, camera))
        store.jumpTo((framed.current = framing.shot(framed.current.instanceIds)).camera);
      else if (before) {
        const held = heldBack(still, store.limits, camera, before);
        // A window that grew may show the whole larger than this.
        store.jumpTo(held.scale < scaleRange(store.limits).min ? withinRange(held, store.limits) : held);
      } else if (box.left !== corner.left || box.top !== corner.top) store.jumpTo(still);
      corner = box;
      windowSize = windowNow;
      covered.current = coveredStage(element);
      store.flush();
    };
    measure();
    // What was seen before the first rack came, or the last one went, says nothing about where things are now.
    const seen = views.get(opened),
      known = seen?.rackless === rackless ? seen : undefined,
      resized = !!known && (known.size.width !== corner.width || known.size.height !== corner.height);
    framed.current = known?.framed ?? null;
    if (!known) store.jumpTo((framed.current = framing.shot([])).camera);
    else if (!resized) store.jumpTo(known.camera);
    else if (framed.current && sameCamera(framed.current.camera, known.camera))
      store.jumpTo((framed.current = framing.shot(framed.current.instanceIds)).camera);
    else {
      // The same middle and the same nearness in a canvas of another size.
      const { x, y } = known.camera,
        moved = {
          ...known.camera,
          x: x + (corner.width - known.size.width) / 2,
          y: y + (corner.height - known.size.height) / 2,
        };
      store.jumpTo(withinRange(moved, store.limits));
    }
    const home = holdFocus();
    if (home && (!known || resized)) store.jumpTo(home);
    store.flush();
    shown = store;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (shown === store) shown = null;
      const { width, height } = store.stage.view;
      views.set(opened, {
        camera: store.destination,
        size: { width, height },
        framed: framed.current,
        beforeFocus: beforeFocus.current,
        focusedId: focusedNow.current,
        rackless: drawnRackless.current,
      });
      store.dispose();
    };
  }, [store, opened]);
  // Kept after the effect above, which so puts away what it saw of one desk before the next one is told.
  useLayoutEffect(() => {
    drawnRackless.current = rackless;
  });

  const whole = useRef(layout.content);
  /**
   * Whether the whole desk is to be shown once the first rack has come or the last one gone. The picture is then moved to
   * another origin and laid out anew, so that nothing else says what the camera was put around. It is if all of it could
   * be seen, and always once the last rack is gone, as what one was close to may be that.
   */
  const showedWhole = useRef<boolean | null>(null);
  useEffect(() => {
    // What has grown can be scrolled to at once.
    if (holding) return store.setStage({ content: layout.content, view: store.stage.view });
    const before = whole.current;
    whole.current = layout.content;
    // A desk that was in the picture as a whole stays so when it grows or shrinks, unless the user has looked elsewhere.
    const showsAll =
      !!layout.things &&
      (showedWhole.current ??
        (!!framed.current &&
          !focusedNow.current &&
          sameCamera(framed.current.camera, store.destination) &&
          sameCamera(framed.current.camera, framing.over(before))));
    showedWhole.current = null;
    store.setStage({ content: layout.content, view: store.stage.view });
    if (!showsAll) return;
    framed.current = framing.shot([]);
    store.flyTo(framed.current.camera, animated);
  }, [store, layout, holding]);

  useSpeakerFit(store, framing, layout, animated, holding);
  // Before the requests: one that comes together with leaving the focus has the last word.
  useFocusFlight(store, holdFocus, focusedId, animated, beforeFocus, focusedNow);
  useCloseFlight(store, framing, latest, closeUp, animated, focusedNow);
  useCameraRequests(store, framing, latest, framed, animated, request);
  return {
    store,
    settledScale,
    /** Told before the picture is moved for a rack that comes where there was none, or goes. */
    beforeMoving(rackGone: boolean) {
      showedWhole.current =
        rackGone || (!focusedNow.current && inSight(store.destination, whole.current, store.limits));
    },
    takeIn(bounds) {
      const {
          destination,
          limits: { view, covered = NO_INSETS },
        } = store,
        from = toWorld(destination, { x: covered.left, y: covered.top }),
        to = toWorld(destination, { x: view.width - covered.right, y: view.height - covered.bottom });
      framing.fly(framing.over(union(bounds, { ...from, width: to.x - from.x, height: to.y - from.y })));
    },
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

/** Moves a view the user has chosen along with the free part of the canvas; all of the rack in sight stays in sight. */
function useRoomMaker(store: CameraStore) {
  const [makeRoom] = useState(() =>
    createRoomMaker<Camera, Insets>((camera, from, to) => {
      return keepInView(movedInto(camera, store.stage, from, to), store.limits);
    }, sameCamera),
  );
  return makeRoom;
}

/**
 * Speakers that come up where they would be cut off are taken into the picture, and once they are gone the view is back
 * where it was, unless it has been moved since. Who has come closer than the rack at hand stays there: a cable in the hand
 * brings them up, and it is being patched.
 */
function useSpeakerFit(
  store: CameraStore,
  framing: ReturnType<typeof cameraFraming>,
  layout: RackLayout,
  animated: boolean,
  holding: boolean,
) {
  const moved = useRef<{ from: Camera; to: Camera } | null>(null),
    speakers = layout.things?.get(SPEAKERS);
  useEffect(() => {
    if (holding) return;
    if (speakers) {
      const closer = store.destination.scale > framing.home().scale * 1.01;
      if (store.stage.focus || closer || inSight(store.destination, speakers, store.limits)) return;
      moved.current = { from: moved.current?.from ?? store.destination, to: framing.over(layout.content) };
      store.flyTo(moved.current.to, animated);
    } else if (moved.current) {
      const { from, to } = moved.current;
      moved.current = null;
      if (sameCamera(store.destination, to)) store.flyTo(from, animated);
    }
  }, [speakers?.x, speakers?.y, speakers?.width, holding]);
}

/** Flies close to a device and back to where the camera was before. */
function useCloseFlight(
  store: CameraStore,
  framing: ReturnType<typeof cameraFraming>,
  layout: RefObject<RackLayout>,
  closeUp: string | null,
  animated: boolean,
  focusedNow: RefObject<string | null>,
) {
  const before = useRef<Camera | null>(null);
  useEffect(() => {
    const bounds = closeUp ? layout.current.things?.get(closeUp) : undefined;
    if (bounds) {
      before.current ??= store.destination;
      framing.fly(framing.around(bounds));
    } else if (before.current) {
      // A module that comes into focus instead has the camera.
      if (!focusedNow.current) store.flyTo(before.current, animated);
      before.current = null;
    }
  }, [closeUp]);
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
