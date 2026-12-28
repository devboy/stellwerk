import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { Patched } from '../model/patched.ts';
import { panelPoint } from '../hardware/panelPoint';
import type { Overlays } from '../overlays/RackOverlays';
import { endReach, RUN_POINTS, type CableSpot, type ScreenBox } from '../overlays/placement';
import { getSceneModules } from '../model/projectIndex';
import type { CableSide } from '../model/cableInHand';
import type { FollowsModule } from '../views/focus/followModule';
import { scaled } from '../design/scale';
import type { DeskPlaces } from './deskOnBoard';
import { plusAside, type Plus } from './plusBeside';
import { boundsOnScreen, toScreen, type Bounds, type Camera, type Point } from './camera';
import { openBelow } from './cameraFraming';
import type { CameraStore } from './cameraStore';
import type { Picked } from './picking';
import { alongCable, middleOfCable, pluggedCables, shownScale } from './plugs';

const boxOf = (at: Point, reach: number): ScreenBox => ({
  left: at.x - reach,
  right: at.x + reach,
  top: at.y - reach,
  bottom: at.y + reach,
});
const asPoint = ({ x, y }: Point) => ({ left: x, top: y });
const plusOnScreen = (camera: Camera, plus: Plus) => {
  const { x, y } = toScreen(camera, plus);
  return { left: x + plusAside(plus), top: y };
};
/** The part of the picture in which the rack is in the open. */
const openView = (store: CameraStore) => ({
  left: 0,
  top: openBelow(store.limits),
  right: store.stage.view.width,
  bottom: store.stage.view.height,
});

const NAME = { width: 120, height: 20 };

type FocusedModule = ReturnType<typeof getSceneModules>[number];

/** Tells the sheet of the focused module where its jacks and controls are, and what stands around it on the stage. */
function followFocus(
  sheet: FollowsModule,
  store: CameraStore,
  now: Camera,
  focused: FocusedModule | undefined,
  modules: ReadonlyMap<string, Bounds>,
  neighbours: ReadonlyMap<string, Bounds> | null,
) {
  const view = openView(store),
    around = focused && modules.get(focused.instance.id);
  if (!focused || !around) {
    sheet.follow(null, view);
    return;
  }
  const on = (point: { xMm: number; yMm: number }) => {
    const { xMm, yMm } = panelPoint(focused.instance, focused.definition, point);
    const scale = shownScale(around, focused.definition);
    return asPoint(toScreen(now, { x: around.x + xMm * scale, y: around.y + yMm * scale }));
  };
  const corner = (x: number, y: number) =>
    asPoint(toScreen(now, { x: around.x + x * around.width, y: around.y + y * around.height }));
  sheet.follow(
    {
      corners: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)],
      ports: new Map(focused.definition.ports.map(port => [port.id, on(port)])),
      controls: new Map(focused.definition.controls.map(control => [control.id, on(control)])),
      neighbours: neighbours
        ? new Map(
            [...neighbours].flatMap(([id, { x, y, width, height }]) =>
              id === focused.instance.id
                ? []
                : [
                    [
                      id,
                      [
                        [x, y],
                        [x + width, y],
                        [x + width, y + height],
                        [x, y + height],
                      ].map(([x, y]) => asPoint(toScreen(now, { x: x!, y: y! }))),
                    ] as const,
                  ],
            ),
          )
        : new Map(),
    },
    view,
  );
}

type Options = {
  canvas: RefObject<HTMLElement | null>;
  store: CameraStore;
  project: Patched;
  modules: ReadonlyMap<string, Bounds>;
  /** Where the modules stand around the focused one, once they have arrived there. */
  neighbours: ReadonlyMap<string, Bounds> | null;
  selectedId: string | null;
  focusedId: string | null;
  menuCableId: string | null;
  jacks: readonly { at: Point }[];
  pointed: Picked;
  pointer: RefObject<Point>;
  desk: DeskPlaces;
  /** The latest request to the camera, by its number. */
  asked: number | undefined;
};

/** Keeps the names and menus over the rack, and the sheet of the focused module, where the camera shows what they belong to. */
export function useOverlayPlacing({
  canvas,
  store,
  project,
  modules,
  neighbours,
  selectedId,
  focusedId,
  menuCableId,
  jacks,
  pointed: { target, element },
  pointer,
  desk,
  asked,
}: Options) {
  const overlays = useRef<Overlays>(null),
    focusSheet = useRef<FollowsModule>(null),
    titles = useRef<readonly ScreenBox[]>([]);
  /** The latest request the camera has set out for. */
  const setOut = useRef(asked),
    placeNow = useRef(() => {});
  // A cable is long, so its name goes where the pointer met it.
  const met = useMemo(() => ({ ...pointer.current }), [element]);
  const cable = useMemo(
    () => (menuCableId ? pluggedCables(project, modules).find(item => item.cable.id === menuCableId) : undefined),
    [project, modules, menuCableId],
  );
  const focused = focusedId ? getSceneModules(project).find(({ instance }) => instance.id === focusedId) : undefined;
  useLayoutEffect(() => {
    const place = (now: Camera) => {
      const { width, height } = store.stage.view,
        view = openView(store),
        inView = ({ x, y }: Point) => x > 0 && x < width && y > view.top && y < height;
      const bounds = selectedId && modules.get(selectedId),
        seen = bounds && boundsOnScreen(now, bounds);
      const plug = (side: CableSide) => {
        const at = cable && toScreen(now, cable[side].at);
        return at && inView(at) ? boxOf(at, 3.5 * now.scale) : null;
      };
      // The menu belongs to a cable of the rack or to one between things.
      const menued = cable ?? desk.cable,
        spot = menued && spotOf(now, menued, 'id' in menued ? menued.id : menued.cable.id, jacks);
      const thing = desk.thing && boxOnScreen(now, desk.thing);
      const hovered = () => {
        if (!element?.isConnected) return null;
        if (target.on === 'cable') return boxOf(met, 0);
        const area = canvas.current!.getBoundingClientRect(),
          box = (element.querySelector('.rack2d-outline, .rack2d-plug-body') ?? element).getBoundingClientRect();
        return {
          left: box.left - area.left,
          top: box.top - area.top,
          right: box.right - area.left,
          bottom: box.bottom - area.top,
        };
      };
      overlays.current?.follow(
        {
          module:
            seen && seen.x < width && seen.x + seen.width > 0 && seen.y > 0 && seen.y < height
              ? { left: seen.x, top: seen.y, right: seen.x + seen.width, bottom: seen.y + seen.height }
              : null,
          plugs: { from: plug('from'), to: plug('to') },
          cable: spot && inView(toScreen(now, middleOfCable(menued!.from, menued!.to))) ? spot : null,
          hovered: hovered(),
          thing,
          thingId: desk.thingId,
          answers: store.flying ? null : setOut.current,
          plus: desk.plus && plusOnScreen(now, desk.plus),
        },
        view,
        desk.cable ? [...titles.current, ...desk.names.map(bounds => nameBox(now, bounds))] : titles.current,
      );
      if (focusSheet.current) followFocus(focusSheet.current, store, now, focused, modules, neighbours);
    };
    placeNow.current = () => place(store.camera);
    placeNow.current();
    return store.onFrame(place);
  });
  // The camera hears of a request in an effect before this one.
  useEffect(() => {
    setOut.current = asked;
    placeNow.current();
  }, [asked]);
  return { overlays, focusSheet, titles };
}

/** Where the menu of this cable opens: at its middle, clear of its ends. Everything lies flat, so this is how it stays. */
function spotOf(
  now: Camera,
  { from, to }: Pick<NonNullable<DeskPlaces['cable']>, CableSide>,
  cable: string,
  jacks: readonly { at: Point }[],
): CableSpot {
  const onScreen = (at: Point) => asPoint(toScreen(now, at));
  return {
    cable,
    at: boxOf(toScreen(now, middleOfCable(from, to)), 12),
    ends: [from, to].map(({ at }) => boxOf(toScreen(now, at), endReach(now.scale))),
    run: alongCable(from, to, RUN_POINTS).map(onScreen),
    jacks: jacks.map(({ at }) => onScreen(at)),
  };
}

const boxOnScreen = (now: Camera, bounds: Bounds): ScreenBox => {
  const { x, y, width, height } = boundsOnScreen(now, bounds);
  return { left: x, top: y, right: x + width, bottom: y + height };
};

/** About where the name of a thing is written, above its top left corner. */
const nameBox = (now: Camera, bounds: Bounds): ScreenBox => {
  const { left, top } = boxOnScreen(now, bounds);
  return { left, top: top - scaled(NAME.height), right: left + scaled(NAME.width), bottom: top };
};
