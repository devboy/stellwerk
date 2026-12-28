import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { SceneProps } from '../views/scene';
import { sameAim } from '../model/moduleInHand';
import { toWorld, type Point, type Size } from './camera';
import type { CameraStore } from './cameraStore';
import { aimAt, carriedPlaces, type Carrying } from './carriedModules';
import type { flatStage } from './focusStage';
import type { RackLayout } from './rackLayout';
import { useGliding } from './useGliding';

const NONE: ReadonlySet<string> = new Set();

type Options = {
  latest: RefObject<SceneProps>;
  layout: RackLayout;
  store: CameraStore;
  onStage(picture: Size): ReturnType<typeof flatStage> | null;
};

/** Where every module is to be seen: in the rack, on the stage of the focus, or following the hand that carries it. */
export function useCarrying({ latest, layout, store, onStage }: Options) {
  const { rack, opened, animations } = latest.current!,
    { project, modulesInHand = null, drop = null, focusedId = null } = rack ?? {};
  const [air, setAir] = useState<Point>({ x: 0, y: 0 });
  const carrying = useMemo(
    (): Carrying | null => (project && modulesInHand && drop ? { project, layout, hand: modulesInHand, drop } : null),
    [project, layout, modulesInHand, drop],
  );
  const { width, height } = store.stage.view;
  const focusStage = useMemo(() => onStage({ width, height }), [focusedId, project, layout, width, height]);
  const places = useMemo(
    () =>
      carrying
        ? carriedPlaces(carrying, air)
        : focusStage
          ? new Map([...layout.modules, ...focusStage.places])
          : layout.modules,
    [carrying, layout, air, focusStage],
  );
  const inAir = carrying && (drop!.aim.on === 'nowhere' || (!drop!.placements.length && drop!.aim.on !== 'desk'));
  const modules = useGliding(
    places,
    useMemo(() => (inAir ? new Set(modulesInHand!.ids) : NONE), [inAir, modulesInHand]),
    animations,
    opened,
  );

  /** Lets the modules in hand follow the pointer at this place in the window, wherever the camera has gone meanwhile. */
  const carryTo = (pointer: Point) => {
    const { rack: inView, onAim } = latest.current!,
      { modulesInHand: carried, drop: plan, project: now } = inView ?? {};
    if (!carried || !plan || !now) return;
    const at = toWorld(store.camera, pointer),
      aim = aimAt({ project: now, layout, hand: carried }, at);
    if (!sameAim(plan.aim, aim)) onAim(aim);
    if (aim.on === 'nowhere') setAir(at);
  };
  return { carrying, focusStage, places, modules, carryTo, liftInto: setAir };
}

/** What was taken in the air follows the camera: once it comes to rest, the pointer is over another place. */
export function useFollowingCamera(
  latest: RefObject<SceneProps>,
  store: CameraStore,
  pointer: RefObject<Point>,
  { carryTo, liftInto }: Pick<ReturnType<typeof useCarrying>, 'carryTo' | 'liftInto'>,
) {
  const modulesInHand = latest.current!.rack?.modulesInHand;
  useEffect(() => {
    if (!modulesInHand) return;
    liftInto(toWorld(store.camera, pointer.current!));
    return store.onSettle(() => {
      if (latest.current!.rack?.drop?.aim.on === 'nowhere') carryTo(pointer.current!);
    });
  }, [modulesInHand, store]);
}
