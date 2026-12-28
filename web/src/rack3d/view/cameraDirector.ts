import * as THREE from 'three';
import { yawOf } from '../../model/desk/place.ts';
import type { Endpoint } from '../../generated/contracts.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { endpointKey } from '../cableSeats.ts';
import { backCorners } from '../desk/backReach.ts';
import { coveredEdges } from '../../views/covered.ts';
import { createRoomMaker, sameMeasures } from '../../views/makingRoom.ts';
import { HP_MM } from '../../generated/contracts.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { type CameraRequest } from '../../views/scene.ts';
import type { Arrival } from '../arrival.ts';
import { caseFrontAt } from '../cabinet.ts';
import { createCameraFlight } from '../cameraFlight.ts';
import {
  closeLimits,
  inRoom,
  limitsAt,
  movedPose,
  roomLimits,
  STILL,
  yawOfMatrix,
  type CloseShot,
  type Room,
} from '../cameraLimits.ts';
import { boxCorners, type CameraPose, type CameraRig, type FreeArea } from '../cameraRig.ts';
import { pointBox } from '../highlights.ts';
import { deskFraming, homeFraming } from '../homeFraming.ts';
import { BARE_DESK_MM, cameFirst, firstRack } from '../../views/subject.ts';
import type { PickPanel } from '../picker.ts';
import { SPEAKER, speakerMiddle } from '../scenery/speakers.ts';
import { speakersInUse } from './deskCamera.ts';
import {
  DESK_VIEW,
  HOME_VIEW,
  rackBounds,
  RACK_VIEWS,
  studioPose,
  THING_VIEW,
  viewOf,
  type Framing,
} from '../views.ts';
import { meanNormal, panelCorners, viewportOf } from './screenSpace.ts';
import type { ViewCamera } from './specialViews.ts';
import type { DeskThings, Standing } from './deskThings.ts';
import type { AtHand } from './rackAtHand.ts';
import type { Surroundings } from './surroundings.ts';
import type { Scene3DProps } from './updates.ts';

export type CameraSurroundings = {
  host: HTMLElement;
  rig: CameraRig;
  /** What the rack at hand answers for its modules. */
  model: AtHand;
  things: DeskThings;
  surroundings: Surroundings;
  /** Where the jacks are, by the key of their endpoint. */
  anchors(): ReadonlyMap<string, CableAnchor>;
  /** Everything that stands on the desk. */
  instruments: THREE.Object3D;
  views: ViewCamera;
  arrival: Arrival;
  props(): Scene3DProps;
  /** Whether there is anything to look at yet. */
  loaded(): boolean;
  /** Brings the rack in line with the props before it is framed. */
  sync(): void;
  wake(): void;
  /** Draws again with the camera where it is. */
  invalidate(): void;
};

export type CameraDirector = {
  /** Keeps this in the picture from now on. */
  frame(framing: Framing, animated?: boolean): void;
  /** Frames it anew, because the window or the rack changed. */
  refit(): void;
  /** Something came to stand beside the rack or left: what is looked at moves into the free part. */
  coverChanged(): void;
  /** Goes to look at something and, with null, back to exactly where the camera was, a view's camera too. */
  visit(what: Framing | null): void;
  request(wanted: CameraRequest): void;
  /** The user takes the camera by hand. */
  userTakes(): void;
  /** A special view takes the camera. Returns where it is, or where it was about to come to rest. */
  viewTakes(): CameraPose;
  /** No view has the camera any more; whatever was framed before comes back. */
  viewsReturned(): void;
  /** Eases back far enough to have these points in the picture too, if they are not, looking the same way. */
  reveal(points: readonly THREE.Vector3[]): void;
  /** Goes back to where it was before the last reveal, unless someone has moved it since. */
  unreveal(): void;
  /** Goes where it was sent, without framing anything. */
  land(pose: CameraPose): void;
  /** The jacks the camera was last sent to, until it is sent somewhere else. */
  shownJacks(): readonly Endpoint[];
  /** Where it is going, or where it is. */
  destination(): CameraPose;
  flying(): boolean;
  /** Moves on. Returns whether the camera moved. */
  step(now: number): boolean;
};

const MODULE_MARGIN = 1.65;
const AROUND_JACK = new THREE.Vector3(120, 90, 90),
  JACK_VIEW = { yaw: 0.1, pitch: 0.55, margin: 1.15 };
/** What asks to see more than one module, which in focus means the module as a whole. */
const OVERVIEWS: readonly CameraRequest['to'][] = [
  'rack',
  'front',
  'side',
  'studio',
  'holder',
  'desk',
  'thing',
  'added',
];
const ZOOM_STEP = 1.3,
  TURN_STEP = { yaw: 0.35, pitch: 0.28 };
/** From further away the rack is too small to do anything with. */
const FARTHEST_MM = { rack: 2600, desk: 4800, views: 5200 };

const samePose = (a: CameraPose, b: CameraPose) =>
  a.target.distanceTo(b.target) < 0.5 &&
  Math.abs(Math.sin((a.yaw - b.yaw) / 2)) < 1e-4 &&
  sameMeasures({ pitch: a.pitch, distance: a.distance }, { pitch: b.pitch, distance: b.distance });

export function createCameraDirector({
  host,
  rig,
  model,
  things,
  surroundings,
  anchors,
  instruments,
  views,
  arrival,
  props,
  loaded,
  sync,
  wake,
  invalidate,
}: CameraSurroundings): CameraDirector {
  const flight = createCameraFlight(rig);
  let framing: Framing | null = !props().studioEnvironment ? { kind: 'rack', view: 'isometric' } : { kind: 'home' };
  /** What the camera was framing before a special view took it, with the case and the free part as they were then. */
  type SetAside = { framing: Framing | null; caseKey: string; free: FreeArea };
  let setAside: SetAside | null = null;
  /** How things were before the camera went to look at something for a while. */
  let before: {
    at: CameraPose;
    /** Where a view that had the camera would have taken it back to. */
    home: CameraPose | null;
    framing: Framing | null;
    setAside: SetAside | null;
    free: FreeArea;
    caseKey: string;
  } | null = null;
  /** What somebody asked to see while the rack was folding. */
  let postponed: CameraRequest | null = null;
  let shown: readonly Endpoint[] = [];
  /** Where the camera was before it drew back to show something on the desk. */
  let unrevealed: { pose: CameraPose; framing: Framing | null } | null = null;
  /** The module in focus as it was framed, in the frame of its rack. */
  let close: CloseShot | null = null;
  /** A stretch of a row somebody wants to have in the picture, once the camera rests. */
  let toSee: { rowId: string; xHp: number; hp: number } | null = null;

  /** Changes with the case at hand, if there is one. */
  const caseNow = () => things.hand()?.caseKey ?? '';
  /** Whether the camera is with the module in focus. */
  const atModule = () => framing?.kind === 'module' && framing.id === props().rack?.focusedId;
  /**
   * The part of the picture that nothing lies over. The view at home also keeps clear of the bars at the top and the
   * bottom; the others let those lie over their edges.
   */
  const uncovered = (home = false): FreeArea => {
    const covered = coveredEdges(host, home),
      { left, right, bottom } = covered,
      top = home ? covered.top : 0,
      width = Math.max(1, host.clientWidth),
      height = Math.max(1, host.clientHeight);
    return {
      width: 1 - (left + right) / width,
      height: 1 - (top + bottom) / height,
      aside: (right - left) / width,
      raise: (bottom - top) / 2 / height,
    };
  };
  /** The free part the camera was last placed for. */
  let free = uncovered();
  /** Where the rack stands: everything about it is measured from its own front. Without one that is the world. */
  const stands = () => model.object.matrixWorld;
  const toRack = () => stands().clone().invert();
  /** The rack at hand as it is built and as it is drawn, or null without one. */
  const inHand = () => {
    const built = things.hand(),
      shown = props().rack;
    return built && shown ? { built, ...shown } : null;
  };
  /** The corners of the box something on the desk takes of the world. */
  const corners = ({ unit }: Standing) => boxCorners(unit.footprint().case);
  /** Where one looks on a bare table. */
  const table = () => {
    const { minX, maxX, minZ, maxZ, topY } = surroundings.layout.desk,
      { width, depth, height } = BARE_DESK_MM,
      x = (minX + maxX) / 2,
      z = (minZ + maxZ) / 2;
    return boxCorners(
      new THREE.Box3(
        new THREE.Vector3(x - width / 2, topY, z - depth / 2),
        new THREE.Vector3(x + width / 2, topY + height, z + depth / 2),
      ),
    );
  };
  /** What a desk without a rack has to show: all that stands on it and the holder's stand, or else the table. */
  const bare = () => {
    const holder = surroundings.holderBounds();
    const standing = things.standing().flatMap(corners);
    if (!standing.length) return table();
    return holder.isEmpty() ? standing : [...standing, ...boxCorners(holder)];
  };
  const caseCorners = () => {
    const rack = inHand();
    return rack ? boxCorners(rackBounds(rack.project)).map(corner => corner.applyMatrix4(stands())) : bare();
  };
  const caseBox = () => new THREE.Box3().setFromPoints(caseCorners());
  /** This view, from as far above as the case at hand asks for. */
  const lookingAt = <View extends { pitch: number }>(view: View): View => {
    const rack = inHand();
    return rack ? viewOf(rack.project, view) : view;
  };
  /** All that stands on a desk without a rack, or its table, as the camera is at home with it. */
  const bareHome = () =>
    deskFraming(things.standing().map(corners), table(), facing(HOME_VIEW), rig.camera.aspect, uncovered(true));
  /** A direction to look from, given as if the rack faced the front. */
  const facing = <View extends { yaw: number }>(view: View): View => ({
    ...view,
    yaw: view.yaw + yawOfMatrix(stands()),
  });
  const makeRoom = createRoomMaker<CameraPose, FreeArea>(
    (pose, from, to) => rig.makeRoom(pose, from, to, caseBox()),
    samePose,
  );
  /** What stands on the desk in front of the rack at hand and overlaps it from left to right. */
  const inFront = (): Standing[] => {
    const rack = things.hand();
    if (!rack) return [];
    const { bounds } = rack.cabinet,
      back = toRack();
    return things.standing().filter(thing => {
      if (thing.kind === 'rack') return false;
      const taken = new THREE.Box3().setFromPoints(corners(thing).map(corner => corner.applyMatrix4(back)));
      return taken.max.x > bounds.min.x && taken.min.x < bounds.max.x && taken.max.z > bounds.max.z;
    });
  };
  /** The corners of the rack as it is by itself: the case, the cable holder and its modules on the desk. */
  const ownSetUp = (): THREE.Vector3[] => {
    const rack = inHand();
    if (!rack) return bare();
    const { placements } = indexProject(rack.project),
      held = new Set(rack.modulesInHand?.ids);
    const onDesk = [...model.panels.values()].filter(
      ({ instanceId }) => !placements.has(instanceId) && !held.has(instanceId),
    );
    // The cable holder is screwed to the first rack of a desk and stays with it.
    const racks = things.standing().filter(thing => thing.kind === 'rack'),
      holds = racks.length < 2 || racks[0]!.unit === rack.built;
    return [
      ...caseCorners(),
      ...(holds ? boxCorners(surroundings.holderBounds()) : []),
      ...onDesk.flatMap(panelCorners),
    ];
  };
  /** The same with what stands in front of it. */
  const setUp = (): THREE.Vector3[] => [...ownSetUp(), ...inFront().flatMap(corners)];
  /** The corners of the speakers, while they have a part in what is done. */
  const speakers = (): THREE.Vector3[] =>
    speakersInUse(props().desk)
      ? surroundings.layout.speakers.flatMap(({ x, z, tweeterY }) =>
          boxCorners(
            new THREE.Box3().setFromCenterAndSize(
              new THREE.Vector3(x, speakerMiddle(tweeterY), z),
              new THREE.Vector3(SPEAKER.width, SPEAKER.height, SPEAKER.depth),
            ),
          ),
        )
      : [];
  const wholeDesk = () => (things.hand() ? [...setUp(), ...things.standing().flatMap(corners)] : bare());
  /** The user can take the camera anywhere around the rack and what belongs to it, but not away from it. */
  const room = (): Room => {
    const cabinet = things.hand()?.cabinet,
      back = toRack(),
      // On a desk there is more to go to than the rack at hand, from further away.
      crowded = things.standing().length > 1,
      reached = crowded ? wholeDesk() : setUp(),
      around = new THREE.Box3().setFromPoints(reached.map(point => point.applyMatrix4(back))),
      beyond = views.bounds();
    if (cabinet) around.union(cabinet.bounds);
    if (beyond) {
      // A large flow is only seen as a whole from further away than a rack's.
      const farthest = Math.max(FARTHEST_MM.views, 2 * beyond.getSize(new THREE.Vector3()).length());
      return { around: around.union(beyond), deskY: -Infinity, farthest, frontAt: () => -Infinity };
    }
    if (!cabinet)
      return { around, deskY: surroundings.layout.desk.topY, farthest: FARTHEST_MM.desk, frontAt: () => -Infinity };
    // Beside the case stand the lamp, the loudspeakers and the cable holder, so there the camera stays in front of all of it.
    const { min, max } = cabinet.bounds;
    return {
      around,
      deskY: things.hand()!.layout.topY,
      farthest: crowded ? FARTHEST_MM.desk : FARTHEST_MM.rack,
      frontAt: (x, y) => (x > min.x && x < max.x ? caseFrontAt(cabinet, y) : max.z),
    };
  };
  /** In focus the module keeps the camera in front of it. Before the first picture there is no room to move in yet. */
  const limits = () => {
    if (!loaded()) return STILL;
    return limitsAt(atModule() && close ? closeLimits(close) : roomLimits(room()), stands());
  };

  /** Seen from between the ways they face, panels fill the picture, not the empty corners of a box around them. */
  const several = (panels: readonly PickPanel[]): CameraPose =>
    rig.framing(
      panels.flatMap(panelCorners),
      facing({ yaw: 0.06, pitch: THREE.MathUtils.clamp(Math.asin(meanNormal(panels).y), 0.12, 0.95), margin: 1.08 }),
      uncovered(),
    );
  /** One module from the front, where it stands. */
  const one = (panel: PickPanel): CameraPose => {
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(panel.object.matrixWorld);
    return rig.framing(
      new THREE.Box3().setFromPoints(panelCorners(panel)),
      {
        yaw: Math.hypot(normal.x, normal.z) < 1e-6 ? yawOfMatrix(stands()) : Math.atan2(normal.x, normal.z),
        pitch: Math.asin(THREE.MathUtils.clamp(normal.y, -1, 1)),
        margin: MODULE_MARGIN,
      },
      uncovered(),
    );
  };
  const module = (id: string, animated: boolean): CameraPose | null => {
    const panel = model.panels.get(id);
    if (!panel) return null;
    if (props().rack?.focusedId !== id) return one(panel);
    // The special views alone know where a module in focus stands, in the frame of its rack, whatever else has it.
    close = views.closeUp(id, animated);
    return close && movedPose(close.pose, stands());
  };
  /** A change of the rack or the case can move what stands in focus; the camera goes with it. */
  const follow = () => {
    const shot = atModule() ? views.closeUpShot() : null;
    if (!shot || !close || samePose(shot.pose, close.pose)) return;
    close = shot;
    flight.to(movedPose(shot.pose, stands()), props().animations);
  };
  /** A device and the room its raised back takes, from where the desk has it: a view may have the object elsewhere. */
  const device = (id: string): CameraPose | null => {
    const thing = props().desk?.things.find(item => item.id === id);
    if (thing?.kind !== 'gear') return null;
    const { widthMm, heightMm, depthMm } = thing.gear.size,
      { x, z, turn } = thing.place,
      yaw = yawOf(turn),
      placed = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z),
      corners = [-1, 1].flatMap(right =>
        [-1, 1].map(front =>
          new THREE.Vector3((right * widthMm) / 2, heightMm, (front * depthMm) / 2).applyMatrix4(placed),
        ),
      ),
      { origin, layout } = surroundings;
    return rig.framing(
      [...corners, ...backCorners(thing)].map(point => point.add({ x: origin.x, y: layout.desk.topY, z: origin.z })),
      { ...THING_VIEW, yaw: THING_VIEW.yaw + yaw },
      uncovered(),
    );
  };
  /** It and the one next to it, so that one sees where it came. */
  const added = (id: string): CameraPose | null => {
    const item = things.of(id);
    if (!item) return null;
    // Without a rack the landing view is of all the devices; the first rack that comes is seen with all of them.
    if (!firstRack(things.standing())) return bareHome();
    if (cameFirst(things.standing(), item)) return rig.framing(wholeDesk(), facing(HOME_VIEW), uncovered(true));
    const own = new THREE.Box3().setFromPoints(corners(item)),
      from = own.getCenter(new THREE.Vector3()),
      [nearest] = things
        .standing()
        .filter(other => other !== item)
        .map(other => corners(other))
        .sort(
          (one, other) =>
            from.distanceTo(new THREE.Box3().setFromPoints(one).getCenter(new THREE.Vector3())) -
            from.distanceTo(new THREE.Box3().setFromPoints(other).getCenter(new THREE.Vector3())),
        );
    return rig.framing([...corners(item), ...(nearest ?? [])], facing(HOME_VIEW), uncovered(true));
  };
  /** A rack of the desk by itself, seen as at home, or a device closely. */
  const thing = (id: string): CameraPose | null => {
    if (things.of(id)?.unit !== things.hand()) return device(id);
    const view = facing(lookingAt(HOME_VIEW));
    return homeFraming(ownSetUp(), [], view, rig.camera.aspect, uncovered(true));
  };
  /** The device at this end, if the jack is one on its back. */
  const deviceBehind = ({ instanceId, portId }: Endpoint) => {
    const thing = props().desk?.things.find(item => item.id === instanceId);
    return thing?.kind === 'gear' && thing.gear.back?.ports.some(({ id }) => id === portId) ? thing : null;
  };
  /** Room for a hand around each jack; a device's back is taken whole, as that is what stands up. */
  const jacks = (ends: readonly Endpoint[]): CameraPose | null => {
    const { origin, layout } = surroundings,
      seats = anchors();
    const points = ends.flatMap(end => {
      const behind = deviceBehind(end);
      if (behind) return backCorners(behind).map(point => point.add({ x: origin.x, y: layout.desk.topY, z: origin.z }));
      const seat = seats.get(endpointKey(end));
      return seat ? boxCorners(new THREE.Box3().setFromCenterAndSize(seat.position, AROUND_JACK)) : [];
    });
    return points.length ? rig.framing(points, facing(JACK_VIEW), uncovered()) : null;
  };
  const poseFor = (next: Framing, animated: boolean): CameraPose | null => {
    if (next.kind === 'studio') return studioPose(surroundings.layout, rig.camera.aspect);
    if (next.kind === 'home') {
      const rack = things.hand();
      if (!rack) return bareHome();
      // Next to words the rack counts, not what stands around it, which would keep it away from them.
      const free = uncovered(true),
        view = facing(lookingAt(HOME_VIEW));
      if (free.width < 1) return rig.framing(caseCorners(), view, free);
      const beside = things.standing().filter(thing => thing.unit !== rack);
      return homeFraming(ownSetUp(), beside.map(corners), view, rig.camera.aspect, free);
    }
    if (next.kind === 'rack') {
      const view = RACK_VIEWS[next.view];
      // The side view shows the profile, which is seen from level.
      if (next.view === 'side') return rig.framing(caseCorners(), facing(view), uncovered());
      // The view a plain room opens with takes the holder along where it stands by itself.
      const points = [...caseCorners(), ...inFront().flatMap(corners)];
      if (next.view === 'isometric' && surroundings.holderApart())
        points.push(...boxCorners(surroundings.holderBounds()));
      return rig.framing(points, facing(lookingAt(view)), uncovered());
    }
    if (next.kind === 'found') return views.found();
    if (next.kind === 'holder') {
      const holder = surroundings.holderBounds();
      return holder.isEmpty() ? null : rig.framing(holder, facing({ yaw: 0.2, pitch: 0.2, margin: 1.5 }), uncovered());
    }
    instruments.updateMatrixWorld(true);
    if (next.kind === 'desk') return rig.framing([...wholeDesk(), ...speakers()], DESK_VIEW, uncovered());
    if (next.kind === 'thing') return thing(next.id);
    if (next.kind === 'added') return added(next.id);
    if (next.kind === 'jacks') return jacks(next.jacks);
    if (next.kind === 'module') return module(next.id, animated);
    const panels = next.ids.flatMap(id => model.panels.get(id) ?? []);
    if (panels.length > 1) return several(panels);
    return panels[0] ? module(panels[0].instanceId, animated) : null;
  };

  const frame = (next: Framing, animated = props().animations) => {
    framing = next;
    // They hold while the user looks around.
    shown = next.kind === 'jacks' ? next.jacks : [];
    unrevealed = null;
    if (!loaded()) return;
    sync();
    const pose = poseFor(next, animated);
    if (!pose) return;
    if (arrival.running() && !animated) {
      arrival.aim(pose);
      wake();
      return;
    }
    arrival.end();
    // A flight that is already on its way there goes on rather than starting anew.
    if (!(animated && flight.flying() && samePose(flight.destination(), pose))) flight.to(pose, animated);
    wake();
  };

  /** The camera isn't kept on what it framed any more. Only a module in focus keeps it. */
  const letGo = () => {
    if (!atModule()) framing = null;
    unrevealed = null;
  };
  /** One step of the keys that turn the camera or move it nearer. */
  const nudge = (to: 'closer' | 'further' | 'left' | 'right' | 'up' | 'down') => {
    const { target, ...pose } = flight.destination(),
      turn = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1], closer: [0, 0], further: [0, 0] }[to];
    const distance = pose.distance * (to === 'closer' ? 1 / ZOOM_STEP : to === 'further' ? ZOOM_STEP : 1);
    rig.limitTo(limits());
    letGo();
    flight.to(
      rig.within({
        ...pose,
        target,
        distance,
        yaw: pose.yaw + turn[0]! * TURN_STEP.yaw,
        pitch: pose.pitch + turn[1]! * TURN_STEP.pitch,
      }),
      props().animations,
    );
    wake();
  };
  const request = (wanted: CameraRequest) => {
    if (atModule() && OVERVIEWS.includes(wanted.to)) return frame(framing!);
    if (
      ['rack', 'front', 'side', 'studio', 'desk', 'thing', 'added', 'jacks'].includes(wanted.to) &&
      views.overview(props().animations)
    )
      return;
    if (views.folded()) {
      if (views.travelling()) postponed = wanted;
      return;
    }
    views.release();
    switch (wanted.to) {
      case 'rack':
        return frame({ kind: 'home' });
      case 'front':
      case 'side':
        return frame({ kind: 'rack', view: wanted.to });
      case 'studio':
      case 'holder':
      case 'desk':
        return frame({ kind: wanted.to });
      case 'thing':
        return frame({ kind: 'thing', id: wanted.thing });
      case 'added':
        return frame({ kind: 'added', id: wanted.thing });
      case 'jacks':
        return frame({ kind: 'jacks', jacks: wanted.jacks });
      case 'modules':
        return frame({ kind: 'modules', ids: wanted.instanceIds });
      case 'stretch':
        toSee = wanted;
        wake();
        return;
      // Nothing is out of reach in 3D for the flat view's chips to name.
      case 'actual':
      case 'reach':
        return;
      default:
        nudge(wanted.to);
    }
  };
  /** Frames the whole set-up if a wanted stretch of a row is out of sight. */
  const showStretch = () => {
    if (!toSee || flight.flying() || atModule()) return;
    const surface = model.rowSurface(toSee.rowId),
      { xHp, hp } = toSee,
      view = viewportOf(host);
    toSee = null;
    if (!surface) return;
    const { left, top, height, host: bank } = surface;
    const seen = [xHp, xHp + hp].every(at =>
      [top, top - height].every(y =>
        pointBox(new THREE.Vector3(left + at * HP_MM, y, 0).applyMatrix4(bank.matrixWorld), rig.camera, view, 0),
      ),
    );
    if (!seen) frame({ kind: 'home' });
  };

  return {
    frame,
    request,
    shownJacks: () => shown,
    refit() {
      free = uncovered();
      if (framing) frame(framing, false);
      else invalidate();
    },
    coverChanged() {
      if (!loaded()) return;
      const was = free;
      free = uncovered();
      // A view with a camera of its own settles this when it hands it back, and in focus the module keeps its place.
      if (setAside || atModule() || sameMeasures(was, free)) return;
      if (framing) return frame(framing, !arrival.running() && props().animations);
      flight.to(makeRoom(flight.destination(), was, free), props().animations);
      wake();
    },
    visit(next) {
      if (next)
        before ??= {
          at: views.heading() ?? flight.destination(),
          home: views.home(),
          framing,
          setAside,
          free,
          caseKey: caseNow(),
        };
      else if (!before) return;
      views.release();
      if (next) {
        frame(next);
        return;
      }
      const { free: then, caseKey } = before!,
        now = uncovered();
      // A view that is still open goes on with its own camera; otherwise it is back to how things were before any view.
      const waits = views.waits(),
        was = waits ? before!.framing : (before!.framing ?? before!.setAside?.framing ?? null),
        left = waits ? before!.at : (before!.home ?? before!.at);
      if (waits) setAside = before!.setAside;
      before = null;
      free = now;
      // Before the first picture there is no place to go back to, only what it will frame.
      if (!loaded()) return frame(was ?? { kind: 'home' });
      // What was framed is framed anew where the case or what lies over it has changed since. A view of some modules is
      // not: they may still be on their way back.
      const anew = was && was.kind !== 'modules' && (!sameMeasures(then, now) || caseNow() !== caseKey);
      if (anew) return frame(was);
      const pose = makeRoom(left, then, now);
      if (!waits && !was && !inRoom(movedPose(pose, toRack()), room())) return frame({ kind: 'home' });
      flight.to(pose, props().animations);
      framing = was;
      wake();
    },
    reveal(points) {
      if (!loaded() || arrival.running() || setAside || atModule()) return;
      const { left, right, bottom } = coveredEdges(host),
        width = Math.max(1, host.clientWidth),
        height = Math.max(1, host.clientHeight),
        edge = new THREE.Vector3();
      // Within the part nothing lies over.
      const seen = points.every(point => {
        edge.copy(point).project(rig.camera);
        return (
          edge.z < 1 &&
          edge.x > (2 * left) / width - 1 &&
          edge.x < 1 - (2 * right) / width &&
          edge.y > (2 * bottom) / height - 1 &&
          edge.y < 1
        );
      });
      if (seen) return;
      const pose = flight.destination();
      unrevealed = { pose, framing };
      if (framing?.kind !== 'home') framing = null;
      const next = framing
        ? poseFor(framing, true)!
        : rig.framing([...setUp(), ...points], { yaw: pose.yaw, pitch: pose.pitch, margin: 1.03 }, uncovered());
      flight.to(next, props().animations);
      wake();
    },
    unreveal() {
      if (!unrevealed) return;
      flight.to(unrevealed.pose, props().animations);
      framing = unrevealed.framing;
      unrevealed = null;
      wake();
    },
    userTakes() {
      // A flight to the module in focus is finished first, so that it always arrives in front.
      const arriving = atModule() && flight.flying();
      rig.limitTo(arriving ? STILL : limits());
      letGo();
      setAside = null;
      if (!arriving) flight.stop();
      views.release();
    },
    viewTakes() {
      const pose = views.home() ?? flight.destination();
      flight.stop();
      setAside ??= { framing, caseKey: caseNow(), free };
      framing = null;
      return pose;
    },
    viewsReturned() {
      if (setAside) {
        const { framing: was, caseKey, free: then } = setAside;
        framing ??= was;
        setAside = null;
        const covering = !sameMeasures(then, free);
        // The way back led to where the camera was before; the case or what lies over it may have changed since, or another view been asked for.
        if (framing && (covering || caseNow() !== caseKey || framing !== was)) frame(framing);
        else if (!framing && covering) flight.to(makeRoom(flight.destination(), then, free), props().animations);
      }
      if (postponed) {
        const wanted = postponed;
        postponed = null;
        request(wanted);
      }
    },
    land: pose => flight.to(pose, true),
    destination: flight.destination,
    flying: flight.flying,
    step(now) {
      follow();
      const moved = flight.step(now);
      showStretch();
      return moved;
    },
  };
}
