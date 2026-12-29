import { gripBox } from './view/gripBox.ts';
import { indexProject } from '../model/projectIndex.ts';
import { onInterfaceScale } from '../design/scale.ts';
import { watchCovering } from '../views/covered.ts';
import { skipArrival } from './arrival.ts';
import { createBreather, runAtOnce } from './backgroundWork.ts';
import * as THREE from 'three';
import { createCarriedModules } from './carriedModules.ts';
import { planBeside } from './deskGear.ts';
import { allBacks } from './desk/flap.ts';
import { createSignalDesk } from './view/signalDesk.ts';
import { createFrameLoop, type FrameObserver } from './frameLoop.ts';
import { gpuCaughtUp } from './gpuFence.ts';
import type { LentScene } from './lentScene.ts';
import { createPatience } from './patience.ts';
import { createPointerInput, type HoverTarget } from './pointerInput.ts';
import { rememberShaders } from './shaderMemory.ts';
import { assembleRack } from './view/assembly.ts';
import { createCameraDirector } from './view/cameraDirector.ts';
import { createDeskPointer } from './view/deskPointer.ts';
import { createDeskCamera } from './view/deskCamera.ts';
import { createDeskReveal } from './view/deskReveal.ts';
import { createFilmCamera, type FilmCamera } from './view/filmCamera.ts';
import { createFilmPlates, type FilmPlates } from './view/filmPlates.ts';
import { createFrame, type Due } from './view/frame.ts';
import { inspectRack, type RackFacts } from './view/inspect.ts';
import { createCostume, createLending } from './view/lending.ts';
import { compileLater, followRoom, loadRack, type Loading } from './view/loading.ts';
import { createLook } from './view/look.ts';
import { createModulePositions } from './view/modulePositions.ts';
import { createPatching } from './view/patching.ts';
import { createDetail } from './view/pipeline.ts';
import { createPointerWorld } from './view/pointerWorld.ts';
import { createReporting, type Reports } from './view/reporting.ts';
import type { SpecialViews, ViewsHost } from './view/specialViews.ts';
import { pointerHeld } from '../views/openMenu.ts';
import { createUpdates, type RackSceneProps } from './view/updates.ts';

export type RackSceneEvents = Reports & {
  onHover(target: HoverTarget | null): void;
  /** How far the first picture is, from 0 to 1. At 1 it is on the canvas. */
  onProgress(fraction: number): void;
  /** Part of the app could not be loaded because the server has moved on to another build. */
  onOutdated(): void;
  /** The first picture could not be prepared. */
  onFailure(): void;
};

export type RackScene = {
  /** Brings the picture in line with the props as they are now. */
  update(): void;
  /** Goes on with a press that began on a grip over the picture. */
  followPress(pointerId: number, start: { x: number; y: number }, time: number): boolean;
  /** What features ask of the special views of the rack. */
  views: Pick<SpecialViews, 'signal' | 'fold' | 'stand'>;
  /** Lets one observer follow which frames are due and drawn. */
  watchFrames(observer: FrameObserver | null): void;
  /**
   * Hands the scene to someone who takes pictures of it, once it is complete. Null if it has gone or is lent already, or
   * once `until` says nobody waits any more.
   */
  lend(until: AbortSignal): Promise<LentScene | null>;
  pictureFacts(): { pixelRatio: number; drawCalls: number; gpuMs: number | null };
  /** Whether the picture is complete and nothing moves. */
  atRest(): boolean;
  /** Both only in a build for browser tests. */
  inspect?: RackFacts;
  filmCamera?: FilmCamera & FilmPlates;
  dispose(): void;
};

/** How long the opening flight waits for the desk and the whole room before it starts with what is there. */
const FLIGHT_WAIT_MS = 3000;

/**
 * Connects project state, the rack's parts, its surroundings, the pointer and the special views, and runs them in each
 * frame. Throws if WebGL is unavailable.
 */
export function createRackScene(
  host: HTMLElement,
  ownProps: () => RackSceneProps,
  events: RackSceneEvents,
  createViews: (host: ViewsHost) => SpecialViews,
): RackScene {
  const costume = createCostume(ownProps),
    { props } = costume;
  const due: Due = { rack: true, hand: false, look: false, shadows: true };
  let sized = false,
    loaded = false,
    complete = false,
    disposed = false,
    active = props().active;
  const breather = createBreather(() => active);
  /** Frames run once the first picture is there, while the view is used and nobody else has the scene. */
  const running = () => loaded && active && !costume.worn();
  const loop = createFrameLoop({
    prepare: now => {
      if (running()) frame.prepare(now);
    },
    draw: () => {
      if (sized && running()) frame.draw();
    },
  });
  const requestSync = () => {
    due.rack = true;
    loop.schedule();
  };
  const requestHand = () => {
    due.hand = true;
    loop.schedule();
  };
  /** The picture is out of date, and unless said otherwise its shadows are too. */
  const changed = (shadows = true) => {
    due.shadows ||= shadows;
    loop.invalidate();
  };

  const assembly = assembleRack(host, {
    props,
    changed: () => changed(),
    moved: () => loop.invalidate(),
    onOutdated: events.onOutdated,
    onPrints: requestSync,
    onSharpened: () => loop.invalidate(),
    wake: () => loop.schedule(),
    onHand: () => {
      handChanged = true;
    },
  });
  const {
    renderer,
    picture,
    scene,
    instruments,
    pipeline,
    libraries,
    cables,
    counts,
    held,
    frames,
    stand,
    lights,
    room,
    handShadow,
    picker,
    rig,
    model,
    modules,
    batches,
    things,
    speakers,
    overlay,
    surroundings,
  } = assembly;
  const stands = () => model.object.matrixWorld;
  const carried = createCarriedModules({
    modules,
    picker,
    rig,
    props,
    // Modules are only ever carried over a rack, so there is one whenever these are asked.
    cabinet: () => things.hand()!.cabinet,
    stands,
    dropArea: () => {
      const { dropArea, topY } = things.hand()!.layout;
      return { ...dropArea, topY };
    },
    deskSlots: alsoParked => {
      const { cabinet, layout } = things.hand()!;
      return alsoParked ? planBeside(props().rack!.project, cabinet, layout, alsoParked).gear : layout.gear;
    },
  });

  const signalDesk = createSignalDesk({
    instruments,
    things,
    libraries,
    layout: () => surroundings.layout,
    stands,
    props,
  });
  const views = createViews({
    signalDesk,
    modules,
    cables,
    rig,
    canvas: renderer.domElement,
    kit: libraries.kit,
    shapes: libraries.shapes,
    unfold: (instanceId, amount) => batches.unfold(instanceId, amount),
    props,
    stands,
    // Without a rack the views that need its case are not offered, and the signal flow measures the desk itself.
    caseBounds: () => things.hand()?.cabinet.bounds ?? new THREE.Box3(),
    desk: () => {
      const rack = things.hand(),
        { min, max } = rack?.cabinet.bounds ?? new THREE.Box3();
      return {
        topY: rack?.layout.topY ?? surroundings.layout.desk.topY,
        caseFrontZ: max.z,
        centerX: (min.x + max.x) / 2,
      };
    },
    viewport: () => ({ width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) }),
    updateMatrices: () => positions.update(),
    arrive: () => positions.arrive(),
    wake: loop.schedule,
    takeCamera: () => director.viewTakes(),
    cameraIsAway: () => director.flying(),
    cameraReturns: () => director.viewsReturned(),
    pointerIsFree: () => active && !costume.worn(),
  });
  scene.add(views.objects.world);
  model.object.add(views.objects.rack);
  /** Another rack of the desk is at hand: what stands with one goes there, and the camera follows. */
  let handChanged = false,
    /** The rack that was last at hand, to tell one that comes where there was none. */
    handWas = things.hand();

  const backs = allBacks(overlay, signalDesk);
  const patching = createPatching({
    backs,
    cables,
    held,
    counts,
    stand,
    picker,
    model,
    things,
    speakers,
    overlay,
    surroundings,
    props,
    moving: carried.moving,
  });
  const positions = createModulePositions({
    instruments,
    things,
    speakers,
    carried,
    handShadow,
    model,
    patching,
    picker,
    views,
    props,
    refreshPointer: () => pointer.refresh(),
    changed,
    refreshDesk: () => desk.refresh(),
    placed: () => revealDesk(),
  });
  const look = createLook({
    rig,
    model,
    things,
    overlay,
    surroundings,
    patching,
    views,
    cables,
    held,
    stand,
    frames,
    lights,
    props,
    landingOnDesk: carried.landingOnDesk,
    shownJacks: () => director.shownJacks(),
    land: pose => director.land(pose),
    onHover: events.onHover,
    onRest: () => sharpen(),
    changed,
    wake: loop.schedule,
  });
  const sharpen = createDetail({
    renderer,
    host,
    camera: rig.camera,
    modules,
    devices: () => things.standing().flatMap(item => (item.kind === 'gear' ? item.unit.prints() : [])),
    faceplates: pipeline.faceplates,
    props,
    pointed: look.rested,
    lent: costume.worn,
  });
  const director = createCameraDirector({
    host,
    rig,
    model,
    things,
    surroundings,
    anchors: () => patching.anchors,
    instruments,
    views: views.camera,
    arrival: look.arrival,
    props,
    loaded: () => loaded,
    sync,
    wake: loop.schedule,
    invalidate: () => loop.invalidate(),
  });
  const revealDesk = createDeskReveal({ modules, rack: things.hand, director, props });
  const desk = createDeskPointer({
    canvas: renderer.domElement,
    rig,
    picker,
    things,
    speakers,
    cables,
    // In focus it stands in the dark, where a click means stepping back.
    holder: ray => (views.closeUp() ? null : stand.pick(ray, Infinity)),
    overlay,
    backs,
    surroundings,
    desk: () => (active && !costume.worn() ? (props().desk ?? null) : null),
    cableInHand: () => !!props().cableInHand,
    pointerHeld: () => pointerHeld(props()),
    aimHand(ray, jack) {
      patching.aimHand(ray, jack, false);
      loop.schedule();
    },
    leftRack(target, hover) {
      look.point(hover);
      // The rack hears nothing of this move, and keys act on what is pointed at.
      props().onPoint({ target: { on: 'desk', at: target }, gripOn: () => null });
    },
    cameraTaken: () => director.userTakes(),
  });
  // What the search listens for comes first; it was set up with the views.
  const pointer = createPointerInput(
    createPointerWorld({
      host,
      canvas: renderer.domElement,
      rig,
      picker,
      cables,
      stand,
      carried,
      model,
      patching,
      look,
      views,
      director,
      desk,
      props,
      active: () => active && !costume.worn(),
      handChanged: requestHand,
      schedule: loop.schedule,
    }),
  );
  /** What the scene is in line with, or on its way to. */
  let heard = ownProps();
  const reporting = createReporting(
    {
      host,
      camera: rig.camera,
      picker,
      cables,
      holderBounds: surroundings.holderBounds,
      rows: model.rowSurface,
      props,
      panel: id => model.panels.get(id),
      patching,
      desk() {
        const { desk: shown, plusAt } = props(),
          id = shown?.inHand?.thing ?? shown?.selectedThing ?? shown?.pointedThing,
          thing = id ? things.of(id) : undefined,
          { x, z } = surroundings.origin;
        return {
          cable: shown && !shown.inHand ? shown.selectedCable : null,
          thing: thing ? gripBox(thing) : (surroundings.studio().find(body => body.thing === id)?.box ?? null),
          thingId: id ?? null,
          plus: plusAt ? new THREE.Vector3(x + plusAt.x, surroundings.layout.desk.topY, z + plusAt.z) : null,
        };
      },
      cabinet: () => {
        const rack = things.hand();
        return rack?.isBuilt ? rack.cabinet : undefined;
      },
      stands,
      hovered: look.hovered,
      risenJack: overlay.risenJack,
      // A frame drawn before the scene has heard of the latest props shows nothing of what they start.
      answers: () => (director.flying() || heard !== ownProps() ? null : heard.cameraRequest?.serial),
      besideFocus: views.besideFocus,
      elsewhere: views.occupied,
      flow: views.showsDesk,
    },
    events,
  );
  const lend = createLending({
    costume,
    renderer,
    scene,
    instruments,
    rig,
    room,
    cables,
    stand,
    model,
    things,
    surroundings,
    look,
    views,
    pipeline,
    sharpen,
    complete: () => complete,
    disposed: () => disposed,
    inView: () => active,
    settle: () => frame.settle(),
    sync,
    syncDue: () => due.rack,
    dressed(back) {
      due.rack = due.shadows = true;
      if (back) loop.invalidate();
    },
  });

  /** Brings everything in line with the props. It can pause wherever it yields, as long as nothing is drawn meanwhile. */
  function* applyProps(): Generator<void, void> {
    due.rack = false;
    views.recall();
    yield* surroundings.arrange();
    yield* applyRack();
  }
  function* applyRack(): Generator<void, void> {
    for (const { unit } of things.standing()) {
      yield* unit.sync(false);
      unit.adoptPanels();
    }
    picker.setPanels([...model.panels.values()]);
    yield;
    views.handOver();
    positions.show(true);
    views.refresh();
    if (views.away()) due.hand = true;
    else look.show();
  }
  function sync() {
    if (due.rack) runAtOnce(applyProps());
    if (!handChanged) return;
    handChanged = false;
    model.object.add(views.objects.rack);
    const came = !handWas && things.hand() ? things.standing().find(({ unit }) => unit === things.hand())?.id : null;
    handWas = things.hand();
    director.frame(came ? { kind: 'added', id: came } : { kind: 'home' });
  }

  const frame = createFrame(
    {
      renderer,
      picture,
      scene,
      instruments,
      rig,
      room,
      host,
      overlay,
      surroundings,
      cables,
      held,
      stand,
      frames,
      carried,
      handShadow,
      positions,
      look,
      views,
      director,
      pointer,
      pipeline,
      reporting,
      sharpen,
      props,
      sync,
      invalidate: () => loop.invalidate(),
    },
    due,
  );
  let pictured = false;
  const patience = createPatience(FLIGHT_WAIT_MS),
    flightAhead = () => active && props().animations && look.arrival.due();
  let deskHere!: () => void,
    deskMissed = false;
  const deskArrival = new Promise<void>(resolve => (deskHere = resolve));
  const heedDesk = () => {
    if (!ownProps().deskComing) deskHere();
  };
  heedDesk();
  const loading: Loading = {
    breather,
    stopped: () => disposed,
    async desk() {
      if (flightAhead()) await patience(deskArrival);
      deskMissed = !!ownProps().deskComing;
    },
    *print() {
      for (const { unit } of things.standing()) yield* unit.sync(false);
    },
    renderer,
    picture,
    scene,
    camera: rig.camera,
    instruments,
    room,
    rack: things.hand,
    surroundings,
    cables,
    pipeline,
    props,
    landed: () => look.arrival.landed(),
    applyRack: () => {
      due.rack = false;
      return applyRack();
    },
    progress: fraction => {
      // Once the picture is shown there is nothing left to wait for.
      if (!pictured) events.onProgress(fraction);
    },
  };
  /** Shows the first picture only once it is complete. */
  async function load() {
    await loadRack(loading);
    if (disposed) return;
    loaded = true;
    director.refit();
    // One that was not waited for to the end is built as soon as it is here.
    if (deskMissed) void deskArrival.then(() => !disposed && requestSync());
    const flies = flightAhead();
    if (!flies) skipArrival();
    let followed: Promise<void> | undefined;
    const follow = () =>
      (followed ??= followRoom(loading).then(() => {
        if (disposed) return;
        look.revealRoom();
        changed();
      }));
    // The flight shows all of the room, so it waits for it, though not for ever.
    if (flies) await patience(follow());
    if (disposed) return;
    room.updateReflections(instruments);
    do await gpuCaughtUp(renderer.getContext() as WebGL2RenderingContext);
    while (!disposed && frame.updateShadows());
    if (disposed) return;
    look.attention.follow(rig.camera);
    // What is drawn for the first time costs most: the end of the flight and then its start, before either is seen. What
    // only passes by on the way is drawn with the end.
    if (sized) frame.draw(flies);
    if (flies) {
      await gpuCaughtUp(renderer.getContext() as WebGL2RenderingContext);
      if (disposed) return;
      look.arrival.begin(rig.pose());
      if (sized) frame.draw();
    }
    pictured = true;
    events.onProgress(1);
    loop.invalidate();
    await follow();
    await look.arrival.landed();
    if (disposed) return;
    rememberShaders();
    complete = true;
    await compileLater(loading, views.samples());
    await handShadow.warmUp();
  }

  const resize = () => {
    const width = host.clientWidth,
      height = host.clientHeight;
    sized = width > 0 && height > 0;
    if (!sized) return;
    assembly.resize(width, height, props().sharpness);
    director.refit();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const stopScale = onInterfaceScale(resize);
  const stopCovering = watchCovering(() => director.coverChanged());
  resize();
  load().catch(error => {
    if (!disposed) {
      console.error(error);
      events.onFailure();
    }
  });

  const follow = createUpdates({
    rack: requestSync,
    search() {
      // Before the first picture, the rack is brought in line with everything anyway.
      if (!loaded || due.rack) requestSync();
      else if (props().rack?.found) {
        views.showFound();
        look.show();
      }
      loop.schedule();
    },
    hand: requestHand,
    look() {
      due.look = true;
      loop.schedule();
    },
    setActive(next) {
      if (next === active) return;
      active = next;
      if (active) loop.invalidate();
    },
    resize,
    deskView: createDeskCamera({ director, overlay: overlay.object }),
    nudge() {
      held.nudge();
      loop.schedule();
    },
    visit(what) {
      // The panels of a module looked at closely are fetched ahead, so that choosing another shows it at once.
      const { rack, presentation } = props();
      if (rack?.focusedId)
        for (const { look } of indexProject(rack.project).panelsOf(rack.focusedId))
          pipeline.faceplates.awaits(look, presentation.faceplateOpacity);
      director.visit(what);
    },
    request: director.request,
  });

  return {
    update() {
      const next = ownProps();
      follow(next);
      heard = next;
      heedDesk();
    },
    followPress: pointer.followPress,
    views,
    watchFrames: loop.observe,
    lend: until => lend(ownProps, until),
    atRest: () => loaded && loop.atRest(),
    pictureFacts: () => ({ ...picture.stats(), drawCalls: renderer.info.render.calls }),
    // A build for browser tests can ask where things are; the app itself can't.
    ...(import.meta.env.VITE_TEST_HOOKS && {
      inspect: inspectRack({
        host,
        camera: rig.camera,
        cables,
        anchors: patching.anchors,
        held,
        stand,
        overlay,
        panels: () => model.panels,
        seats: patching.seats,
      }),
      filmCamera: {
        ...createFilmCamera(rig, director),
        ...createFilmPlates(renderer, picture, scene, rig.camera, () => surroundings.layout),
      },
    }),
    dispose() {
      disposed = true;
      look.dispose();
      breather.stop();
      observer.disconnect();
      stopScale();
      stopCovering();
      loop.dispose();
      reporting.dispose();
      pointer.dispose();
      views.dispose();
      signalDesk.dispose();
      assembly.dispose();
    },
  };
}
