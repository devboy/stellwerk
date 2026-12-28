import * as THREE from 'three';
import type { Patched } from '../../model/patched.ts';
import { SPEAKERS } from '../../generated/contracts.ts';
import { LIGHT, LIT } from '../../design/scene.ts';
import type { LitPlace, LitScene } from '../../rack3d/attention.ts';
import { jacketRadius, plugTail } from '../../rack3d/cableBody.ts';
import { KEY_WHOLE_RAD, type KeyPlace } from '../../rack3d/lighting.ts';
import { createNames } from '../../model/names.ts';
import { anchorIn, type FollowingCable, type FollowingCables } from '../followingCables.ts';
import type { MovableRack } from '../movableRack.ts';
import type { Director, Layout } from '../motion/director.ts';
import { frameOf, type Pose } from '../motion/pose.ts';
import { cascade, glide } from '../motion/travel.ts';
import { placeIn, vantage } from '../motion/vantage.ts';
import { arrangeSignals, type Arrangement } from './arrangement.ts';
import { kept } from './kept.ts';
import { createJackGlow } from './jackGlow.ts';
import { shortName } from './shortName.ts';
import { reachedBy, readSignals, type SignalGraph } from './signalGraph.ts';
import { createStreamCoat, presenceOf, disposeShapes, type StreamCoat } from './streamCoat.ts';
import { streamLine } from './streamLine.ts';
import { routeStream, type Obstruction } from './streamRoute.ts';

/**
 * The patch as the signal sees it: patched modules leave the rack and stand in the order in which they feed each other,
 * and their cables turn into streams of light. The picture depends only on how far it has come and how far the light has
 * travelled, so it can be shown at any speed, in any order and backwards.
 */
export type SignalWorld = {
  /** What it adds to the scene. */
  object: THREE.Object3D;
  /** Reads the patch. Every module has to be where it belongs and every cable has to hang. */
  read(project: Patched, caseBounds: THREE.Box3): void;
  /** Cables hang differently now, while modules stay as they are. */
  readCables(): void;
  /** Whether there is anything patched to show. */
  empty(): boolean;
  /**
   * `progress` leads from the rack at 0 to the signal world at 1; `seconds` is how long the light has been running.
   * `moved` says that something is elsewhere than when it was last shown; without it only the light moves on.
   */
  show(progress: number, seconds: number, moved?: boolean): void;
  /** What stands in the light at the progress last shown. */
  light(): LitScene;
  keyLight(): KeyPlace;
  /** Lets modules get to a new place in the arrangement, if it has one. */
  follow(animated: boolean): void;
  /** Brings some streams forward; the others go dim. Null treats all alike. */
  bringForward(cableIds: ReadonlySet<string> | null): void;
  /** Goes on with fading streams in and out. Returns whether any still does. */
  step(seconds: number, animated: boolean): boolean;
  /** The space the modules take up when they are all in place. */
  bounds(): THREE.Box3;
  /** The corners of all modules, or of some, when they are in place. */
  corners(instanceIds?: readonly string[]): THREE.Vector3[];
  /** The middles of the modules, in the order in which the signal reaches them. */
  path(): THREE.Vector3[];
  graph(): SignalGraph;
  /** Where the name of a module goes now. */
  nameplate(id: string, into: THREE.Vector3, side?: 'below' | 'above'): THREE.Vector3 | null;
  /** One of each new material, to be compiled before it is needed. */
  samples(): THREE.Object3D;
  dispose(): void;
};

/** Looked at slightly from the side, the way of the signal leads towards the user. */
export const SIGNAL_VIEW = vantage(0.34, 0.07);
/** The modules stand in front of the rack, turned part of the way to the user and a little towards the middle. */
const STAGE = { ahead: 620, above: 340, turned: 0.6, arc: 2400 };
/** The rack stays behind as a dark shape; the lamps of the room go out. */
const DARK = { ...LIGHT.signals, softness: 120, margin: 40 };
/** The key light comes from above the user's left shoulder: this far to the side, up and towards the user from the middle of the modules. */
const KEY = { across: -1050, up: 1000, near: 1250 };
/** How much of their light cables show: all of them alike, those asked for, and the others then. */
const LEVEL = { patch: 0.8, asked: 1, other: 0.04 },
  FADE_SECONDS = 0.18;
/** How much of its light a thing keeps that the chosen cables don't reach. */
const FAINT_THING = 0.1;
/** How bright the jack a signal runs into is between arrivals, and how much an arrival adds, against the jack it leaves. */
const JACK = { rest: 0.55, arrival: 0.45 };
const NAMEPLATE_BELOW_MM = 9;
/** About the size of a name under a module, which cables go around as well. */
const NAME = { height: 27, perLetter: 7.6 };
/** Cables that go around a module keep this distance, each a little different so that they never run into one line. */
const CLEARANCE = { least: 13, step: 8, ways: 5 };

type Stream = {
  cable: FollowingCable;
  look: string;
  coat: StreamCoat;
  level: number;
  wanted: number;
  /** How much of its plugs was last asked of the cable. */
  plugs?: number;
  /** The side of the jack the signal runs into. */ destination: number;
};

export function createSignalWorld({
  rack,
  cables,
  director,
  updateMatrices,
  viewport,
}: {
  rack: MovableRack;
  cables: FollowingCables;
  director: Director;
  updateMatrices(): void;
  viewport(): { height: number };
}): SignalWorld {
  const object = new THREE.Group(),
    glow = createJackGlow(),
    streams = new Map<string, Stream>();
  let posed = 0;
  object.name = 'signal-world';
  object.add(glow.object);
  object.visible = false;
  // Stays, because a shader is forgotten together with the last material that uses it.
  const sample = createStreamCoat({ color: '#ffffff', kind: 'audio', reversed: false, certain: true });
  let project: Patched | null = null,
    graph: SignalGraph = { streams: [], moduleIds: [] },
    arrangement: Arrangement | null = null,
    layout: Layout = { modules: new Map() };
  let forward: ReadonlySet<string> | null = null,
    dressed = false;
  // Both are slow to find for a large patch, and hold while nothing they are found from has changed.
  const arrangements = kept<Arrangement>(),
    ways = kept<ReturnType<typeof streamLine>[]>();
  const bounds = new THREE.Box3(),
    caseMiddle = new THREE.Vector3(),
    size = new THREE.Vector3(),
    at = new THREE.Vector3(),
    facing = new THREE.Quaternion();
  /** The light's boxes are measured like the layout, from where the rack stands. */
  const atRack = new THREE.Object3D();
  atRack.matrixAutoUpdate = atRack.matrixWorldAutoUpdate = false;
  const signalsPlace = {
    key: 'signals',
    object: atRack,
    center: new THREE.Vector3(),
    half: new THREE.Vector3(),
    light: 1,
    soft: 1,
  };
  const rackPlace = {
    key: 'signals-rack',
    object: atRack,
    center: new THREE.Vector3(),
    half: new THREE.Vector3(),
    light: 1,
    soft: 12,
  };
  const key: KeyPlace = { from: new THREE.Vector3(), onto: new THREE.Vector3(), part: 0 };
  const lit: { room: number; places: LitPlace[] } = { room: 1, places: [] };
  /** The things that are out of the light, or on their way there or back: how far, from 0 to 1, and where to. */
  const dimmed = new Map<string, { part: number; wanted: number; place: LitPlace }>();
  const fade = () => {
    const reached = reachedBy(graph, forward);
    for (const [id, thing] of dimmed) thing.wanted = reached && !reached.has(id) ? 1 : 0;
    for (const id of reached ? graph.moduleIds : []) {
      const object = rack.object(id);
      if (reached!.has(id) || dimmed.has(id) || !object) continue;
      const room = rack.room(id)!,
        place = {
          key: `faint:${id}`,
          object,
          center: room.getCenter(new THREE.Vector3()),
          half: room.getSize(new THREE.Vector3()).multiplyScalar(0.5),
          light: 1,
          module: !rack.litByPoint(id),
        };
      dimmed.set(id, { part: 0, wanted: 1, place });
    }
  };
  const light = () => {
    lit.places = [signalsPlace, rackPlace];
    for (const { part, place } of dimmed.values()) {
      place.light = signalsPlace.light * (1 - (1 - FAINT_THING) * part * key.part);
      lit.places.push(place);
    }
    return lit;
  };

  const layOut = () => {
    const modules = new Map<string, Pose>(),
      middle = new THREE.Vector3(caseMiddle.x, caseMiddle.y + STAGE.above, caseMiddle.z + STAGE.ahead);
    bounds.makeEmpty();
    for (const [id, { x, y, z }] of arrangement!.standings) {
      modules.set(id, {
        position: placeIn(SIGNAL_VIEW, x, y, z).add(middle),
        quaternion: new THREE.Quaternion().setFromAxisAngle(upright, SIGNAL_VIEW.yaw * STAGE.turned - x / STAGE.arc),
        scale: rack.shrink(id),
      });
    }
    for (const point of cornersOf(modules)) bounds.expandByPoint(point);
    bounds.getCenter(key.onto);
    placeKey(cornersOf(modules));
    layout = { modules, timing: cascade(arrangement!.order, id => (rack.size(id)?.width ?? 0) / 300) };
  };
  /** The lamp stays where it is for a small patch, and draws back as far as it takes to light all of a large one. */
  const placeKey = (corners: readonly THREE.Vector3[]) => {
    const toward = placeIn(SIGNAL_VIEW, KEY.across, KEY.up, KEY.near),
      usual = toward.length(),
      spread = Math.tan(KEY_WHOLE_RAD),
      from = new THREE.Vector3();
    toward.normalize();
    const distance = corners.reduce((far, corner) => {
      from.subVectors(corner, key.onto);
      const along = from.dot(toward);
      return Math.max(far, along + from.addScaledVector(toward, -along).length() / spread);
    }, usual);
    key.from.copy(toward).multiplyScalar(distance).add(key.onto);
  };
  /** Where the corners of modules are at some poses. */
  const cornersOf = (modules: ReadonlyMap<string, Pose>, ids: Iterable<string> = modules.keys()) =>
    [...ids].flatMap(id => {
      const pose = modules.get(id),
        panel = rack.size(id);
      return pose && panel
        ? [-0.5, 0.5].flatMap(x =>
            [-0.5, 0.5].map(y =>
              new THREE.Vector3(x * panel.width, y * panel.height, 0)
                .multiplyScalar(pose.scale)
                .applyQuaternion(pose.quaternion)
                .add(pose.position),
            ),
          )
        : [];
    });
  /**
   * Finds cables a way between the modules as they will be seen: all of them, or only those that have none yet, which is
   * far less work while the last ones are still being hung.
   */
  const layLines = (all = true) => {
    const due = [...cables.all()].filter(({ id }) => all || !cables.shaped(id));
    if (!due.length) return;
    const seen = ({ x, y, z }: THREE.Vector3) => {
        at.set(x, y, z);
        return { x: at.dot(SIGNAL_VIEW.right), y: at.dot(SIGNAL_VIEW.up) };
      },
      depthOf = (point: THREE.Vector3) => point.dot(SIGNAL_VIEW.toward);
    const names = createNames(project!),
      modules = [...layout.modules.keys()].map((id): Obstruction => {
        const spots = cornersOf(layout.modules, [id]).map(seen),
          across = spots.map(({ x }) => x),
          upward = spots.map(({ y }) => y);
        return {
          id,
          left: Math.min(...across),
          right: Math.max(...across),
          bottom: Math.min(...upward),
          top: Math.max(...upward),
        };
      });
    const obstructions = modules.flatMap((module): Obstruction[] => {
      const { id, left, right, bottom } = module,
        middle = (left + right) / 2,
        half = (shortName(names.module(id)).length * NAME.perLetter) / 2;
      return [
        module,
        {
          id: `name of ${id}`,
          left: middle - half,
          right: middle + half,
          bottom: bottom - NAME.height,
          top: bottom - 2,
        },
      ];
    });
    const frames = new Map(
      [...layout.modules].map(([id, pose]) => [id, frameOf(new THREE.Matrix4(), pose, rack.size(id)!)]),
    );
    const laid = due.flatMap(cable => {
      const [start, end] = cable.away.map((jack, side) => {
        const id = cable.instanceIds[side]!,
          frame = frames.get(id);
        return frame && plugTail(anchorIn(jack, rack.asSeen(id, frame)));
      });
      return start && end ? [{ cable, start, end }] : [];
    });
    // Finding the ways is the heavy part, and they hold as long as the plugs and what stands between them do.
    const found = [obstructions, laid.map(({ cable, start, end }) => [cable.id, start, end])];
    const lines = all ? ways(found, () => laid.map(findWay)) : laid.map(findWay);
    laid.forEach(({ cable }, index) => cables.shape(cable.id, lines[index]!));
    function findWay({ cable, start, end }: (typeof laid)[number]) {
      const from = seen(start.position),
        to = seen(end.position),
        corners = routeStream(
          from,
          to,
          cable.instanceIds,
          obstructions,
          CLEARANCE.least + (cable.index % CLEARANCE.ways) * CLEARANCE.step,
        );
      const [near, far] = [depthOf(start.position), depthOf(end.position)],
        way = [from, ...corners, to],
        along = [0];
      for (let index = 1; index < way.length; index += 1)
        along.push(
          along[index - 1]! + Math.hypot(way[index]!.x - way[index - 1]!.x, way[index]!.y - way[index - 1]!.y),
        );
      return streamLine(
        start,
        end,
        corners.map(({ x, y }, index) =>
          placeIn(SIGNAL_VIEW, x, y, THREE.MathUtils.lerp(near, far, along[index + 1]! / Math.max(1, along.at(-1)!))),
        ),
      );
    }
  };
  const dropStream = (id: string) => {
    streams.get(id)?.coat.dispose();
    streams.delete(id);
  };
  const readStreams = () => {
    if (!project) return;
    cables.read(project);
    dressed = false;
    glow.resize(project.patch.connections.length * 2);
    const colors = new Map(project.patch.connections.map(({ id, color = '#c68d57' }) => [id, color])),
      before = new Set(streams.keys());
    for (const stream of graph.streams) {
      const cable = cables.get(stream.cableId);
      if (!cable) continue;
      const color = colors.get(cable.id)!,
        widenFromMm = stream.withinDevice ? jacketRadius(cable.jacks) : undefined,
        look = [color, stream.kind, stream.reversed, stream.certain, widenFromMm].join('|'),
        known = streams.get(cable.id);
      before.delete(cable.id);
      if (known && known.look !== look) known.coat.dispose();
      streams.set(cable.id, {
        cable,
        look,
        coat: known?.look === look ? known.coat : createStreamCoat({ color, widenFromMm, ...stream }),
        level: known?.level ?? LEVEL.patch,
        wanted: known?.wanted ?? LEVEL.patch,
        destination: stream.reversed ? 0 : 1,
      });
      cable.away.forEach(({ position }, side) => {
        const { width, height } = rack.size(cable.instanceIds[side]!) ?? { width: 0, height: 0 },
          { x, y } = rack.onPanel(cable.instanceIds[side]!, position, at);
        glow.within(cable.index * 2 + side, x, width - x, height + y, -y);
      });
    }
    for (const id of before) dropStream(id);
  };

  /** The room goes dark from the outside in, until only the modules in front are lit. */
  const setLight = (progress: number) => {
    atRack.matrixWorld.copy(rack.stands());
    const closed = glide(progress / 0.85),
      narrow = (from: number, to: number) => Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * closed);
    bounds.getCenter(signalsPlace.center);
    bounds.getSize(size).multiplyScalar(0.5).addScalar(DARK.margin);
    signalsPlace.half.set(narrow(7000, size.x), narrow(7000, size.y), narrow(7000, size.z));
    signalsPlace.soft = narrow(2500, DARK.softness);
    signalsPlace.light = 1 + (LIT.signals - 1) * closed;
    rackPlace.light = 1 + (DARK.rack - 1) * closed;
    lit.room = narrow(1, DARK.room);
    key.part = closed;
  };
  /** Puts a cable and the light around its jacks where the modules are now. */
  const pose = ({ cable }: Stream, progress: number) => {
    cables.draw(cable, glide((progress - 0.04) / 0.8));
    for (let side = 0; side < 2; side += 1) {
      glow.place(cable.index * 2 + side, cable.seats[side]!.position, rack.facing(cable.instanceIds[side]!, facing));
    }
  };
  const shine = (stream: Stream, strength: number, seconds: number) => {
    const { cable, coat, level, destination } = stream,
      plugs = 1 - strength * (1 - presenceOf(level));
    coat.show(strength, level, seconds, cable.length, viewport().height);
    // Painting a cable anew has its batch written again, so only a change is asked for.
    if (stream.plugs !== plugs) cable.puppet.emphasis((stream.plugs = plugs));
    for (let side = 0; side < 2; side += 1)
      glow.light(
        cable.index * 2 + side,
        coat.light,
        strength * level * (side === destination ? JACK.rest + JACK.arrival * coat.arrival() : 1),
      );
  };
  const undress = () => {
    if (!object.visible) return;
    dressed = object.visible = false;
    cables.rest();
  };

  return {
    object,
    read(next, caseBounds) {
      project = next;
      graph = readSignals(project);
      // A large device stands a little smaller among the modules, and the speakers are where it all ends.
      const sizeOf = (id: string) => {
        const panel = rack.size(id),
          shrink = rack.shrink(id);
        return panel && { width: panel.width * shrink, height: panel.height * shrink };
      };
      arrangement = arrangements([graph, graph.moduleIds.map(sizeOf)], () => arrangeSignals(graph, sizeOf, SPEAKERS));
      caseBounds.getCenter(caseMiddle).setZ(caseBounds.max.z);
      caseBounds.getCenter(rackPlace.center);
      // The desk it stands on stays dark.
      caseBounds
        .getSize(rackPlace.half)
        .multiplyScalar(0.5)
        .setY((caseBounds.max.y - caseBounds.min.y) / 2 - 14);
      layOut();
      readStreams();
      layLines();
      // Modules may be drawn anew since the light was last told which of them are out of it.
      for (const [id, { place }] of dimmed) place.object = rack.object(id) ?? place.object;
      fade();
    },
    readCables() {
      readStreams();
      // One that had not been hung yet when the patch was read has no way of its own so far.
      if (project) layLines(false);
    },
    empty: () => layout.modules.size === 0,
    follow(animated) {
      if (director.progress('takeover') > 0) director.show('takeover', layout, animated);
    },
    show(progress, seconds, moved = true) {
      const anew = moved || progress !== posed || !dressed;
      if (anew) {
        posed = progress;
        if (progress > 0 && !director.busy()) director.show('takeover', layout, false);
        director.hold('takeover', progress);
        director.step(0);
        updateMatrices();
        setLight(progress);
      }
      if (progress <= 0) {
        undress();
        return;
      }
      if (!dressed)
        for (const stream of streams.values()) {
          stream.cable.puppet.dress(stream.coat);
          // It gets its own look back whenever it comes to rest.
          stream.plugs = undefined;
        }
      dressed = object.visible = true;
      const strength = glide((progress - 0.2) / 0.7);
      for (const stream of streams.values()) {
        if (anew) pose(stream, progress);
        shine(stream, strength, seconds);
      }
      glow.commit();
    },
    light,
    keyLight: () => key,
    bringForward(cableIds) {
      forward = cableIds;
      fade();
      for (const [id, stream] of streams)
        stream.wanted = !forward ? LEVEL.patch : forward.has(id) ? LEVEL.asked : LEVEL.other;
    },
    step(seconds, animated) {
      let fading = false;
      for (const stream of streams.values()) {
        if (stream.level === stream.wanted) continue;
        const change = animated ? seconds / FADE_SECONDS : 1;
        stream.level += Math.max(-change, Math.min(change, stream.wanted - stream.level));
        fading = true;
      }
      for (const [id, thing] of dimmed) {
        if (thing.part === thing.wanted) {
          if (!thing.part) dimmed.delete(id);
          continue;
        }
        const change = animated ? seconds / FADE_SECONDS : 1;
        thing.part += Math.max(-change, Math.min(change, thing.wanted - thing.part));
        fading = true;
      }
      return fading;
    },
    bounds: () => bounds.clone(),
    corners: ids => cornersOf(layout.modules, ids),
    path: () => arrangement?.order.map(id => layout.modules.get(id)!.position.clone()) ?? [],
    graph: () => graph,
    nameplate(id, into, side = 'below') {
      const module = layout.modules.has(id) ? rack.object(id) : null,
        panel = rack.size(id);
      return module && panel
        ? into
            .set(0, (side === 'below' ? -1 : 1) * (panel.height / 2 + NAMEPLATE_BELOW_MM), 0)
            .applyMatrix4(rack.middleOf(id))
        : null;
    },
    samples() {
      const samples = new THREE.Group(),
        geometry = new THREE.PlaneGeometry();
      samples.add(new THREE.Mesh(geometry, sample.jacket), new THREE.Mesh(geometry, sample.halo), glow.sample());
      samples.children.forEach(child => {
        child.receiveShadow = child.castShadow = true;
      });
      return samples;
    },
    dispose() {
      for (const id of [...streams.keys()]) dropStream(id);
      sample.dispose();
      glow.dispose();
      disposeShapes();
    },
  };
}

const upright = new THREE.Vector3(0, 1, 0);
