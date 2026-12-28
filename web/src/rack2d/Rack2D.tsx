import { useCallback, useLayoutEffect, useMemo, useRef, type FocusEvent, type RefObject } from 'react';
import { looksLike } from '../design/scene';
import { scaled } from '../design/scale';
import { overlayContent } from '../overlays/labels';
import { RackOverlays } from '../overlays/RackOverlays';
import { cursorOver, jackOf, meaningOfPress, moduleOf, performClick } from '../views/rackGesture';
import { pointerHeld } from '../views/openMenu';
import { patchOf, type SceneProps, type SceneRack } from '../views/scene';
import type { Activate } from './anchorKeys';
import { AnnotationLayer } from './AnnotationLayer';
import type { Case, Endpoint } from '../generated/contracts';
import { joinedDesk, layBoard } from './board';
import { wiredCables } from './looseEnds';
import { handlersOf, handOf } from '../views/deskHandlers';
import { speakersShown } from './speakers';
import { besideAll } from './plusBeside';
import { deskPlaces, namedThings, useStayingPut } from './deskOnBoard';
import { DeskFromAbove, type Above } from './DeskFromAbove';
import { DeskThings } from './DeskThings';
import { DeskWiring } from './DeskWiring';
import { ViewEdges } from './ViewEdges';
import { reachableThings } from './edgeChips';
import { InvitingJacks } from './InvitingJacks';
import { cableRings } from '../model/jackRing';
import { unscoped } from '../model/desk/ends.ts';
import { endpointOf } from '../model/desk/wiring.ts';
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

export type Rack2DProps = SceneProps & {
  /** The HP ruler over the rack. */
  showRulers: boolean;
};

/** `asked` is false while the other view is asked for and this one only takes part in the change. */
export function Rack2D(props: Rack2DProps & { asked: boolean }) {
  const { rack: inView, cableInHand, menuCableId, animations, presentation, desk } = props,
    project = patchOf(props),
    {
      selectedInstanceId = null,
      selectedIds = NONE,
      modulesInHand,
      focusedId = null,
      part = null,
      reportCase = null,
    } = inView ?? {};
  const root = useRef<HTMLElement>(null),
    canvas = useRef<HTMLDivElement>(null),
    scene = useRef<SVGSVGElement>(null),
    spaceHeld = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const hand = handOf(props),
    added = modulesInHand?.added;
  // What is only in the hand takes no room on the desk.
  const rack = useMemo(() => {
    const drawn = inView?.project;
    return drawn
      ? layoutRack(
          added?.length
            ? { ...drawn, instances: drawn.instances.filter(instance => !added.some(({ id }) => id === instance.id)) }
            : drawn,
        )
      : null;
  }, [inView?.project, added]);
  const speakers = !!desk && speakersShown(desk);
  const board = useMemo(
      () => (desk ? layBoard(desk.things, desk.atHand, speakers, rack) : null),
      [desk?.things, desk?.atHand, speakers, rack],
    ),
    // Without a rack there is always a desk, which the picture is of.
    layout = board?.layout ?? rack!;
  const plus = useMemo(() => board?.plus ?? besideAll(rack!.content), [board, rack]);
  const onStage = (picture: Size) =>
    inView && focusedId ? flatStage(inView.project, layout.modules, focusedId, picture) : null;
  // A desk keeps its view while another of its racks is taken at hand.
  const camera = useRackCamera(
      canvas,
      layout,
      desk ? `desk ${desk.id}` : props.opened,
      desk?.atHand === null,
      animations,
      onStage,
      focusedId,
      desk?.closeUp ?? null,
      !!cableInHand || !!desk?.cableInHand,
      props.cameraRequest,
      props.asked,
    ),
    { store, settledScale } = camera;
  useStayingPut(store, layout.content, board?.desk, desk ? desk.atHand : undefined, camera.beforeMoving);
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

  const above = useRef<Above>(null);
  const activate: Activate = useCallback((target, shift = false) => {
    const hand = handOf(latest.current);
    performClick(handlersOf(latest.current), meaningOfPress({ target, shift, hand }).click, target, shift);
  }, []);
  const { events, move, moving, followPress, pinching } = useRackPress({
    canvas,
    store,
    spaceHeld,
    hand,
    cable: cableInHand,
    handlers: {
      ...handlersOf(props),
      onDoubleClickBeside: at => {
        const point = onRack({ clientX: at.x, clientY: at.y }),
          thing = [...(layout.things ?? [])].find(([id, bounds]) => id !== desk?.atHand && contains(bounds, point));
        // A device is looked at closely; on a rack that is not a device's, nothing happens.
        if (thing) desk?.onLookAt(thing[0]);
        else if (inView && contains(layout.caseBounds, point)) props.onOpenCase();
      },
    },
    pick,
    dropping,
    pullsPlugs: props.pullsPlugs,
    modulesIn: box => modulesWithin(layout.modules, box),
  });
  useNavigationInput(root, canvas, camera, spaceHeld, pinching);
  const { pointed, pointer, show } = usePointed({
      canvas,
      store,
      pick,
      busy: moving || hand === 'modules' || hand === 'thing' || pointerHeld(props),
    }),
    { target } = pointed;
  const { stage, cables } = useShownCables(props, target, hand, focusStage);
  useFollowingCamera(latest, store, pointer, { carryTo, liftInto });
  const report = (event: { clientX: number; clientY: number }) => {
    // Asked of the desk as it is now: a thing may have been taken since the last render.
    if (latest.current.desk?.inHand) {
      above.current?.aim(event);
      return;
    }
    if (latest.current.rack?.modulesInHand) {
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
  useSceneTransform(scene, canvas, store, layout, inView?.project.case, reportCase);

  const joined = useMemo(
    () => board && joinedDesk(desk!.atHand, project, modules, board.others),
    [board, desk?.atHand, project, modules],
  );
  /** A cable that hangs from a jack on another thing is drawn from there. */
  const fromAfar =
    desk?.cableInHand?.plugged && desk.cableInHand.plugged.thing !== desk.atHand ? desk.cableInHand : null;
  const heldFromAfar = useMemo(
    () =>
      fromAfar && joined
        ? { kind: 'new' as const, from: joined.endpoint(fromAfar.plugged!), color: fromAfar.color }
        : null,
    [joined, fromAfar?.plugged, fromAfar?.color],
  );
  const saved = useMemo(
    () =>
      desk && joined
        ? [
            ...project.patch.connections,
            ...wiredCables(
              desk.cables.filter(({ id }) => id !== desk.cableInHand?.cable),
              joined,
            ),
          ]
        : project.patch.connections,
    [project, joined, desk?.cables, desk?.cableInHand?.cable],
  );
  /** The rings of the jacks on the board, which on a desk goes by other ids than the rule does for a device. */
  const ringOf = useMemo(() => {
    if (!cableInHand && !desk?.cableInHand) return null;
    const ring = cableRings(project, desk, cableInHand);
    if (!desk) return ring;
    return ({ instanceId, portId }: Endpoint) => {
      const { thing, own } = unscoped(instanceId),
        // An id that names no thing is the rack at hand's own, or without one a device's or the speakers'.
        of = thing ?? desk.atHand ?? instanceId,
        rackThing = desk.things.find(({ id }) => id === of)?.kind === 'rack';
      return ring(endpointOf({ thing: of, instance: rackThing ? own : undefined, port: portId }, desk.atHand));
    };
  }, [project, cableInHand, desk?.cableInHand?.plugged, desk?.cableInHand?.cable, desk?.cables, desk?.atHand]);
  /** What the cable in hand could end in beside the rack; nothing while the view is given to one thing. */
  const reachable = useMemo(
    () => (board && joined && ringOf && !focusedId ? reachableThings(board.others, joined, ringOf) : []),
    [board, joined, ringOf, focusedId],
  );
  const pointedAt = target.on === 'desk' && target.at.on === 'jack' ? target.at : null;
  const deskFloats = useMemo(() => deskPlaces(board, joined, plus, props), [board, joined, plus, desk, props.plusAt]);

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
    desk: deskFloats,
    asked: props.cameraRequest?.serial,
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
    <section
      ref={root}
      className="rack2d"
      aria-label={inView ? 'Rack from the front' : 'Desk from the front'}
      data-testid="rack2d"
    >
      <div
        ref={canvas}
        className="rack2d-viewport"
        data-testid="rack2d-canvas"
        data-focus={focusedId ?? undefined}
        data-cursor={moving ? 'moving' : cursorOver(target, hand)}
        role="application"
        tabIndex={0}
        aria-label={desk ? 'Desk' : `${inView!.project.case.name} rack`}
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
          {desk?.atHand && <rect {...layout.caseBounds} fill="transparent" data-thing-body={desk.atHand} />}
          {inView && (
            <RackScene
              project={inView.project}
              layout={layout}
              modules={modules}
              carrying={carrying}
              scale={settledScale}
              selectedIds={selectedIds}
              hand={cableInHand}
              selectedCableIds={menuCableId ? props.selectedCableIds : NONE}
              part={part}
              fitting={inView.fitting}
              marks={inView.marks}
              faceplateOpacity={presentation.faceplateOpacity}
              cables={cables}
              stage={stage}
              onStage={focusStage?.places ?? null}
              activate={activate}
            />
          )}
          {/* What lies over the things steps back with the rack while one module is looked at. */}
          <g opacity={looksLike(stage.dusk.rack)}>
            {joined && (
              <DeskWiring
                desk={desk!}
                joined={joined}
                things={layout.things!}
                shown={presentation.cables === 'all'}
                lit={cables.lit}
              />
            )}
            {ringOf && (
              <InvitingJacks
                project={joined?.project ?? project}
                modules={joined?.modules ?? modules}
                ringOf={ringOf}
                within={focusStage?.places ?? null}
              />
            )}
            {board && <ThingNames names={namedThings(desk!, board, props.showRulers)} px={scaled(1) / settledScale} />}
          </g>
          <CableHandling
            project={heldFromAfar ? joined!.project : project}
            modules={heldFromAfar ? joined!.modules : modules}
            hand={heldFromAfar ?? cableInHand}
            saved={saved}
            farEnd={desk?.cableInHand?.plugged && joined ? joined.endpoint(desk.cableInHand.plugged) : null}
            pointer={pointer}
            over={pointedAt && joined ? joined.endpoint({ ...pointedAt, port: pointedAt.id }) : jackOf(target)}
            store={store}
            animated={animations}
            missedJack={props.missedJack}
          />
        </svg>
      </div>
      {inView && !focusedId && !reportCase && (
        <AnnotationLayer
          store={store}
          project={inView.project}
          layout={layout}
          places={modules}
          hoveredId={moduleOf(target)}
          selectedId={selectedInstanceId}
          rulers={props.showRulers}
          titles={titles}
        />
      )}
      {props.asked && !desk?.inHand && (
        <ViewEdges store={store} things={reachable} request={props.cameraRequest} onTakeIn={camera.takeIn} />
      )}
      {desk?.inHand && <DeskFromAbove ref={above} desk={desk} inHand={desk.inHand} />}
      <RackOverlays
        ref={overlays}
        content={overlayContent(props, target, true)}
        large={hand === 'cable'}
        menu={props.menu}
        asked={props.cameraRequest?.serial}
        onTake={id => props.onTakeModules(id, null)}
        onPull={props.onPullPlug}
        onCarry={followPress}
        plus={!focusedId && !reportCase && props.plus}
        onTakeThing={desk ? id => desk.onTakeThing(id, null) : undefined}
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
  of: Case | undefined,
  reportCase: SceneRack['reportCase'],
) {
  useLayoutEffect(() => {
    const move = ({ x, y, scale }: Camera) => {
      scene.current!.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    };
    move(store.camera);
    return store.onFrame(move);
  }, [store]);
  useLayoutEffect(() => {
    if (!reportCase || !of) return;
    const report = (now: Camera) => reportCase(rowsOnScreen(of, layout, now, canvas.current!.getBoundingClientRect()));
    report(store.camera);
    return store.onFrame(report);
  }, [store, layout, of, reportCase]);
}
