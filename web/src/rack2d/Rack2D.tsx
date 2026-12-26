import { useCallback, useLayoutEffect, useMemo, useRef, type FocusEvent, type RefObject } from 'react';
import { looksLike } from '../design/scene';
import { scaled } from '../design/scale';
import { overlayContent } from '../overlays/labels';
import { RackOverlays } from '../overlays/RackOverlays';
import { cursorOver, jackOf, meaningOfPress, moduleOf, performClick, type HandFull } from '../views/rackGesture';
import { type SceneProps } from '../views/scene';
import type { Activate } from './anchorKeys';
import { AnnotationLayer } from './AnnotationLayer';
import type { Case } from '../generated/contracts';
import type { Bounds, Camera, Size } from './camera';
import type { CameraStore } from './cameraStore';
import { CableHandling } from './CableHandling';
import { targetOfElement } from './picking';
import { flatStage } from './focusStage';
import { layoutRack, contains, type RackLayout } from './rackLayout';
import { rowsOnScreen } from './rowsOnScreen';
import { RackScene } from './RackScene';
import { useCarrying, useFollowingCamera } from './useCarrying';
import { useNavigationInput } from './useNavigationInput';
import { useOverlayPlacing } from './useOverlayPlacing';
import { usePicking } from './usePicking';
import { usePointed } from './usePointed';
import { useRackCamera } from './useRackCamera';
import { useRackPress } from './useRackPress';
import { useShownCables } from './useShownCables';
import './rack2d.css';

const NONE: ReadonlySet<string> = new Set();

export type Rack2DProps = SceneProps & {
  /** The HP ruler over the rack. */
  showRulers: boolean;
};

export function Rack2D(props: Rack2DProps) {
  const {
    project,
    selectedInstanceId,
    selectedIds,
    cableInHand,
    modulesInHand,
    menuCableId,
    focusedId,
    part,
    animations,
    presentation,
    reportCase,
  } = props;
  const root = useRef<HTMLElement>(null),
    canvas = useRef<HTMLDivElement>(null),
    scene = useRef<SVGSVGElement>(null),
    spaceHeld = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const hand: HandFull = cableInHand ? 'cable' : modulesInHand ? 'modules' : 'empty',
    added = modulesInHand?.added;
  // What is only in the hand takes no room on the desk.
  const layout = useMemo(
    () =>
      layoutRack(
        added?.length
          ? { ...project, instances: project.instances.filter(instance => !added.some(({ id }) => id === instance.id)) }
          : project,
      ),
    [project, added],
  );
  const onStage = (picture: Size) => (focusedId ? flatStage(project, layout.modules, focusedId, picture) : null);
  const camera = useRackCamera(canvas, layout, project.name, animations, onStage, focusedId, props.cameraRequest),
    { store, settledScale } = camera;
  const { carrying, focusStage, places, modules, carryTo, liftInto } = useCarrying({ latest, layout, store, onStage });
  const { jacks, dropping, pick, onRack } = usePicking({
    root,
    canvas,
    store,
    project,
    modules,
    hand,
    hasSelectedCables: props.selectedCableIds.size > 0,
  });

  const activate: Activate = useCallback((target, shift = false) => {
    const { cableInHand: cable, modulesInHand: carried } = latest.current;
    performClick(
      latest.current,
      meaningOfPress({ target, shift, hand: cable ? 'cable' : carried ? 'modules' : 'empty' }).click,
      target,
    );
  }, []);
  useNavigationInput(root, canvas, camera, spaceHeld);
  const { events, move, moving, followPress } = useRackPress({
    canvas,
    store,
    spaceHeld,
    hand,
    cable: cableInHand,
    handlers: {
      ...props,
      onDoubleClickBeside: at => {
        if (contains(layout.caseBounds, onRack({ clientX: at.x, clientY: at.y }))) props.onOpenCase();
      },
    },
    pick,
    dropping,
    pullsPlugs: props.pullsPlugs,
    modulesIn: box => modulesWithin(layout.modules, box),
  });
  const { pointed, pointer, show } = usePointed({ canvas, store, pick, busy: moving || hand === 'modules' }),
    { target } = pointed;
  const { stage, cables } = useShownCables(props, target, hand, focusStage);
  useFollowingCamera(latest, store, pointer, { carryTo, liftInto });
  const report = (event: { clientX: number; clientY: number }) => {
    if (latest.current.modulesInHand) {
      carryTo(pointer.current);
      return;
    }
    const picked = pick(event),
      at = onRack(event);
    props.onPoint({
      target: picked.target,
      gripOn(id) {
        const bounds = modules.get(id);
        return bounds && contains(bounds, at) ? { x: at.x - bounds.x, y: at.y - bounds.y } : null;
      },
    });
  };
  useSceneTransform(scene, canvas, store, layout, props.project.case, props.reportCase);
  const { overlays, focusSheet, titles } = useOverlayPlacing({
    canvas,
    store,
    project,
    modules,
    neighbours: modules === places ? (focusStage?.places ?? null) : null,
    selectedId: selectedInstanceId,
    focusedId,
    menuCableId,
    jacks,
    pointed,
    pointer,
  });

  const onFocus = (event: FocusEvent) => {
    if (!event.target.matches(':focus-visible')) return;
    const at = targetOfElement(event.target),
      id = moduleOf(at),
      bounds = id && layout.modules.get(id);
    if (!bounds) return;
    camera.reveal(bounds);
    show({ target: at, element: event.target });
    props.onPoint({ target: at, gripOn: () => null });
  };
  return (
    <section ref={root} className="rack2d" aria-label="Rack from the front" data-testid="rack2d">
      <div
        ref={canvas}
        className="rack2d-viewport"
        data-testid="rack2d-canvas"
        data-focus={focusedId ?? undefined}
        data-cursor={moving ? 'moving' : cursorOver(target, hand)}
        role="application"
        tabIndex={0}
        aria-label={`${project.case.name} rack`}
        {...events}
        onPointerMove={event => {
          if (move(event)) report(event);
        }}
        onPointerLeave={() => props.onPoint(null)}
        onFocus={onFocus}
      >
        <svg
          ref={scene}
          className="rack2d-scene"
          width="1"
          height="1"
          style={{
            ['--px' as string]: scaled(1) / settledScale,
            ['--dusk-over' as string]: 1 - looksLike(stage.dusk.rack),
          }}
        >
          <RackScene
            project={project}
            layout={layout}
            modules={modules}
            carrying={carrying}
            scale={settledScale}
            selectedIds={selectedIds}
            hand={cableInHand}
            selectedCableIds={menuCableId ? props.selectedCableIds : NONE}
            part={part}
            fitting={props.fitting}
            marks={props.marks}
            faceplateOpacity={presentation.faceplateOpacity}
            cables={cables}
            stage={stage}
            onStage={focusStage?.places ?? null}
            activate={activate}
          />
          <CableHandling
            project={project}
            modules={modules}
            hand={cableInHand}
            pointer={pointer}
            over={jackOf(target)}
            store={store}
            animated={animations}
            missedJack={props.missedJack}
          />
        </svg>
      </div>
      {!focusedId && !reportCase && (
        <AnnotationLayer
          store={store}
          project={project}
          layout={layout}
          places={modules}
          hoveredId={moduleOf(target)}
          selectedId={selectedInstanceId}
          rulers={props.showRulers}
          titles={titles}
        />
      )}
      <RackOverlays
        ref={overlays}
        content={overlayContent(props, target, true)}
        large={hand === 'cable'}
        menu={menuCableId ? props.cableMenu : null}
        onTake={id => props.onTakeModules(id, null)}
        onPull={props.onPullPlug}
        onCarry={followPress}
      />
      {focusedId && props.focusSheet?.(focusSheet)}
    </section>
  );
}

/** The modules whose middle lies in the box. */
function modulesWithin(modules: ReadonlyMap<string, Bounds>, box: Bounds): string[] {
  return [...modules]
    .filter(
      ([, { x, y, width, height }]) =>
        x + width / 2 >= box.x &&
        x + width / 2 <= box.x + box.width &&
        y + height / 2 >= box.y &&
        y + height / 2 <= box.y + box.height,
    )
    .map(([id]) => id);
}

/** The whole scene moves with one transform; React draws it again only when the movement has ended. */
function useSceneTransform(
  scene: RefObject<SVGSVGElement | null>,
  canvas: RefObject<HTMLElement | null>,
  store: CameraStore,
  layout: RackLayout,
  of: Case,
  reportCase: SceneProps['reportCase'],
) {
  useLayoutEffect(() => {
    const move = ({ x, y, scale }: Camera) => {
      scene.current!.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    };
    move(store.camera);
    return store.onFrame(move);
  }, [store]);
  useLayoutEffect(() => {
    if (!reportCase) return;
    const report = (now: Camera) => reportCase(rowsOnScreen(of, layout, now, canvas.current!.getBoundingClientRect()));
    report(store.camera);
    return store.onFrame(report);
  }, [store, layout, of, reportCase]);
}
