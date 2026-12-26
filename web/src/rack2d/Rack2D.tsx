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
import type { RackTarget } from '../views/rackGesture';
import type { DeskScene } from '../views/desk';
import { joinedDesk, layBoard, type Board } from './board';
import { DeskFromAbove } from './DeskFromAbove';
import { DeskOverlays, ThingGrip } from './DeskOverlays';
import { DeskThings } from './DeskThings';
import { DeskWiring } from './DeskWiring';
import { ThingNames } from './ThingNames';
import type { Bounds, Camera, Point, Size } from './camera';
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
const PLUS_CLEAR_MM = 40;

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
    desk,
  } = props;
  const root = useRef<HTMLElement>(null),
    canvas = useRef<HTMLDivElement>(null),
    scene = useRef<SVGSVGElement>(null),
    spaceHeld = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const hand: HandFull = cableInHand || desk?.cableInHand ? 'cable' : modulesInHand ? 'modules' : 'empty',
    added = modulesInHand?.added;
  // What is only in the hand takes no room on the desk.
  const rack = useMemo(
    () =>
      layoutRack(
        added?.length
          ? { ...project, instances: project.instances.filter(instance => !added.some(({ id }) => id === instance.id)) }
          : project,
      ),
    [project, added],
  );
  const board = useMemo(() => (desk ? layBoard(desk, rack) : null), [desk, rack]),
    layout = board?.layout ?? rack;
  const onStage = (picture: Size) => (focusedId ? flatStage(project, layout.modules, focusedId, picture) : null);
  // A desk keeps its view while another of its racks is taken at hand.
  const camera = useRackCamera(
      canvas,
      layout,
      desk ? 'desk' : project.name,
      animations,
      onStage,
      focusedId,
      props.cameraRequest,
    ),
    { store, settledScale } = camera;
  useStayingPut(store, layout.content, board?.desk, desk?.atHand);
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
    const { cableInHand: cable, modulesInHand: carried, desk: on } = latest.current;
    const full = cable || on?.cableInHand ? 'cable' : carried ? 'modules' : 'empty';
    performClick(handlersOf(latest.current), meaningOfPress({ target, shift, hand: full }).click, target, shift);
  }, []);
  useNavigationInput(root, canvas, camera, spaceHeld);
  const { events, move, moving, followPress } = useRackPress({
    canvas,
    store,
    spaceHeld,
    hand,
    cable: cableInHand,
    handlers: {
      ...handlersOf(props),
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
    desk?.onDeskPoint(picked.target.on === 'desk' ? picked.target.at : null);
    props.onPoint({
      target: picked.target.on === 'desk' ? { on: 'nothing' } : picked.target,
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

  const joined = useMemo(
    () => board && joinedDesk(desk!.atHand, project, modules, board.others),
    [board, desk?.atHand, project, modules],
  );
  /** A cable that hangs from a jack on another thing is drawn from there. */
  const fromAfar =
    desk?.cableInHand?.plugged && desk.cableInHand.plugged.thing !== desk.atHand ? desk.cableInHand : null;
  const pointedAt = target.on === 'desk' && target.at.on === 'jack' ? target.at : null;
  const floating = useMemo(
    () => floatingOnDesk(board, layout, props),
    [board, layout, desk, props.plus, props.plusAt, props.deskMenu],
  );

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
        aria-label={desk ? 'Desk' : `${project.case.name} rack`}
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
          {board && (
            <DeskThings
              desk={desk!}
              others={board.others}
              scale={settledScale}
              faceplateOpacity={presentation.faceplateOpacity}
              cables={presentation.cables === 'all'}
            />
          )}
          {/* A click on the case of the rack at hand chooses it on the desk. */}
          {desk && <rect {...layout.caseBounds} fill="transparent" data-thing-body={desk.atHand} />}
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
          {joined && (
            <DeskWiring desk={desk!} joined={joined} things={layout.things!} shown={presentation.cables === 'all'} />
          )}
          {board && <ThingNames names={namedThings(desk!, board, props.showRulers)} />}
          <CableHandling
            project={fromAfar ? joined!.project : project}
            modules={fromAfar ? joined!.modules : modules}
            hand={
              fromAfar ? { kind: 'new', from: joined!.endpoint(fromAfar.plugged!), color: fromAfar.color } : cableInHand
            }
            pointer={pointer}
            over={pointedAt && joined ? joined.endpoint({ ...pointedAt, port: pointedAt.id }) : jackOf(target)}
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
      {!focusedId && !reportCase && floating.length > 0 && <DeskOverlays store={store} items={floating} />}
      {desk?.inHand && <DeskFromAbove desk={desk} inHand={desk.inHand} />}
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

/** What a press can do: the rack's own, and with a desk also what is done beside it. */
function handlersOf(props: SceneProps) {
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
function floatingOnDesk(board: Board | null, layout: RackLayout, { desk, plus, plusAt, deskMenu }: SceneProps) {
  const items: Parameters<typeof DeskOverlays>[0]['items'][number][] = [];
  if (board && desk) {
    const things = board.layout.things!,
      chosen = desk.selectedThing && !desk.inHand ? things.get(desk.selectedThing) : undefined,
      cable = desk.selectedCable ? desk.cables.find(({ id }) => id === desk.selectedCable) : undefined;
    if (chosen) {
      const at = { x: chosen.x + chosen.width / 2, y: chosen.y };
      items.push({ key: 'grip', at, hang: 'above', content: <ThingGrip desk={desk} thing={desk.selectedThing!} /> });
      if (deskMenu)
        items.push({ key: 'menu', at: { x: chosen.x + chosen.width, y: chosen.y }, hang: 'beside', content: deskMenu });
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

const namedThings = (desk: DeskScene, { layout }: Board, rulers: boolean) =>
  desk.things.map(({ id, name }) => ({ name, bounds: layout.things!.get(id)!, ruled: rulers && id === desk.atHand }));

/** The picture's origin lies on the rack at hand. When another rack is taken, the camera moves along, so nothing jumps. */
function useStayingPut(store: CameraStore, content: Bounds, origin: Point | undefined, atHand: string | undefined) {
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
