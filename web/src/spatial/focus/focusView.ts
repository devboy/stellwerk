import { sameArrangement } from '../../model/sameArrangement.ts';
import * as THREE from 'three';
import type { Project } from '../../generated/contracts.ts';
import { focusLayout } from '../../design/layouts/focusLayout.ts';
import { seenHeight, type Standing } from '../../design/layouts/stage.ts';
import { springStep, SPRINGS, TIMES, type Moving } from '../../design/motion.ts';
import type { CloseShot } from '../../rack3d/cameraLimits.ts';
import { plugTail } from '../../rack3d/cableBody.ts';
import { routeCable, type CableAnchor } from '../../rack3d/cableRoute.ts';
import type { KeyPlace } from '../../rack3d/lighting.ts';
import { anchorIn, type FollowingCable, type FollowingCables } from '../followingCables.ts';
import type { MovableRack } from '../movableRack.ts';
import type { Director } from '../motion/director.ts';
import type { Obstacle } from '../../rack3d/obstacles.ts';
import { frameOf, type PanelSize } from '../motion/pose.ts';
import { glide } from '../motion/travel.ts';
import { focusNeighbours } from './focusNeighbours.ts';

/** How far a module is unfolded, 0 when it is whole: its knobs and jacks come forward, its circuit board goes back. */
export type Unfold = (instanceId: string, amount: number) => void;
export type FocusWorld = {
  rack: MovableRack;
  cables: FollowingCables;
  director: Director;
  unfold: Unfold;
  /** How far a jack comes forward in an unfolded module. Its plug comes along. */
  jackForwardMm: number;
  updateMatrices(): void;
  /** Where the rack stands in the world. Modules are laid out in its frame; cables are in the world. */
  stands(): THREE.Matrix4;
};

export type FocusRequest = {
  id: string;
  project: Project;
  caseBounds: THREE.Box3;
  aspect: number;
  /** The part of the picture that words at its left edge take. */
  words: number;
};

/**
 * One module at the centre of attention: it comes out of the rack and unfolds, with what feeds it on its left and what it
 * feeds on its right, joined by their cables.
 */
export type FocusView = {
  /** Puts a module in focus, or takes everything back. Returns where to look from, or null if it isn't there. */
  show(focus: FocusRequest | null, animated: boolean): CloseShot | null;
  /** Where `show` would look from, without moving anything. */
  aim(focus: FocusRequest): CloseShot | null;
  /** Where to look from at the module in focus as it is laid out now. */
  shot(): CloseShot | null;
  /** The rack changed while everything was put back where it belongs. */
  refresh(project: Project, caseBounds: THREE.Box3, animated: boolean): void;
  /** Whether any module is, or is about to be, away from its place. */
  active(): boolean;
  /** Whether modules are on their way. */
  travelling(): boolean;
  /** Cables hang differently now. */
  rehang(): void;
  /**
   * Moves on by some seconds. Returns whether anything has to be shown again. If it isn't `alone`, another view
   * already moves modules and cables, and only what is left of this one goes away.
   */
  step(seconds: number, animated: boolean, alone: boolean): boolean;
  /** The module in focus. Null as soon as it is on its way back. */
  focused(): string | null;
  /** What stands beside it, and it together with them. */
  neighbours(): readonly string[];
  modules(): ReadonlySet<string>;
  /** The space all of them take up once they are in place, with the cables between them. */
  bounds(): THREE.Box3;
  /** Where the key light has to be for them. */
  keyLight(): KeyPlace;
  /** The cables that join them. */
  cableIds(): ReadonlySet<string>;
};

/** In front of the case, where the modules stand free. */
const AHEAD_MM = 230;
/** It unfolds once it has come most of the way. */
const UNFOLDS_AFTER = 0.62;
/**
 * From the middle of what is in focus to where its key light comes from, as a part of how far away the eye is: from the
 * upper left like the rack's, so that knobs and jacks have a lit and a shaded side, but no nearer than `nearest`, where the
 * light's shadows begin, and larger, so that they stay soft.
 */
const KEY = { from: new THREE.Vector3(-1.5, 1.25, 1.2), nearest: 900, strength: 0.9, size: 1.5 };
const AROUND_MM = { depth: 60, below: 30 };
const FADE_SECONDS = 0.24;
/** How far in front of panels cables hang. */
const BEFORE_MM = 9;
/** They have room to hang in a wide curve, unlike in the rack, but keep above this part of the picture, where the hints are. */
const LOOSENESS = 0.04,
  LOWEST = 0.075;

/**
 * A panel in focus or beside it, which cables hang in front of. Around it they may go back again, but no faster than they move
 * away from its edge, so that none is cut off there.
 */
function panelInFront(frame: THREE.Matrix4, { width, height }: PanelSize): Obstacle {
  const inverse = frame.clone().invert(),
    local = new THREE.Vector3(),
    before = BEFORE_MM / new THREE.Vector3().setFromMatrixScale(frame).x;
  return {
    pushOut(point) {
      local.set(point.x, point.y, point.z).applyMatrix4(inverse);
      const beside = Math.hypot(Math.max(-local.x, 0, local.x - width), Math.max(local.y, 0, -height - local.y)),
        nearest = before - beside;
      if (local.z >= nearest) return;
      local.setZ(nearest).applyMatrix4(frame);
      point.x = local.x;
      point.y = local.y;
      point.z = local.z;
    },
  };
}
/** Hangs a cable in front of every panel all the way, no lower than `lowest`. */
function hangCable(
  start: CableAnchor,
  end: CableAnchor,
  index: number,
  panels: readonly Obstacle[],
  lowest: number,
): THREE.Vector3[] {
  const line = routeCable(start, end, index, panels, LOOSENESS),
    bottom = Math.min(...line.map(({ y }) => y)),
    knee = Math.min(start.position.y, end.position.y);
  // One that would leave the picture hangs in a flatter curve of the same kind.
  if (bottom < lowest && knee > lowest)
    for (const point of line)
      if (point.y < knee) point.y = knee + ((point.y - knee) * (knee - lowest)) / (knee - bottom);
  // The last smoothing of the route no longer minds the panels.
  for (const point of line.slice(2, -2)) for (const panel of panels) panel.pushOut(point, 0);
  return line;
}
/** A point of a line, however many points that has. */
function along(into: THREE.Vector3, line: readonly THREE.Vector3[], part: number): THREE.Vector3 {
  const place = part * (line.length - 1),
    index = Math.min(line.length - 2, Math.floor(place));
  return into.lerpVectors(line[index]!, line[index + 1]!, place - index);
}

export function createFocusView({
  rack,
  cables,
  director,
  unfold,
  jackForwardMm,
  updateMatrices,
  stands,
}: FocusWorld): FocusView {
  let shown: FocusRequest | null = null,
    own: ReadonlySet<string> = new Set(),
    stale = false,
    read = false;
  const unfolded = new Map<string, Moving>();
  /** Where the jacks at the focused module are while it is whole. */
  const jacks: { jack: CableAnchor; instanceId: string; whole: THREE.Vector3 }[] = [];
  let beside: string[] = [],
    together: ReadonlySet<string> = new Set(),
    others: ReadonlySet<string> = new Set(),
    moving = false;
  const bounds = new THREE.Box3(),
    key: KeyPlace = {
      from: new THREE.Vector3(),
      onto: new THREE.Vector3(),
      part: 0,
      strength: KEY.strength,
      size: KEY.size,
    };
  /** How much of a cable is still to be seen, for those that aren't whole. */
  const seen = new Map<string, number>();
  /** The way from one module in focus to the next: cables go over from the line they had. */
  let change: {
    part: number;
    lines: Map<string, { from: THREE.Vector3[]; to: readonly THREE.Vector3[]; line: THREE.Vector3[] }>;
  } | null = null;

  let lastProject: Project | null = null;
  const readRack = (project: Project) => {
    lastProject = project;
    rack.settle();
    cables.read(project);
    readJacks();
    for (const [id, amount] of unfolded) unfold(id, amount.value);
  };
  const readJacks = () => {
    jacks.length = 0;
    for (const { jacks: pair, instanceIds } of cables.all())
      pair.forEach((jack, side) => jacks.push({ jack, instanceId: instanceIds[side]!, whole: jack.position.clone() }));
    read = true;
    raiseJacks();
  };
  const raiseJacks = () => {
    for (const { jack, instanceId, whole } of jacks)
      jack.position.copy(whole).setZ(whole.z + jackForwardMm * (unfolded.get(instanceId)?.value ?? 0));
  };
  /** The lines of the cables between modules that will stand here, from tail to tail. */
  const layLines = (animated: boolean) => {
    const { id } = shown!,
      frames = new Map(
        [...standings].map(([other, pose]) => [other, frameOf(new THREE.Matrix4(), pose, rack.size(other)!)]),
      ),
      panels = [...frames].map(([other, frame]) => panelInFront(frame, rack.size(other)!));
    const joins = ({ instanceIds }: FollowingCable) =>
      instanceIds.includes(id) && instanceIds.every(other => standings.has(other));
    const before =
      director.progress('focus') > 0 && animated
        ? new Map([...cables.all()].map(cable => [cable.id, cable.points.map(point => point.clone())]))
        : null;
    own = new Set([...cables.all()].filter(joins).map(cable => cable.id));
    change = null;
    for (const cable of cables.all()) {
      const [start, end] = own.has(cable.id)
        ? cable.jacks.map((jack, side) => {
            const other = cable.instanceIds[side]!;
            return plugTail(anchorIn(jack, rack.asSeen(other, frames.get(other)!)));
          })
        : [];
      const to = start && end ? hangCable(start, end, cable.index % 2, panels, lowest) : null;
      to?.forEach(point => point.applyMatrix4(stands()));
      const from = before?.get(cable.id);
      cables.shape(cable.id, to);
      if (from?.some(point => point.lengthSq() > 0) && (to || wasOwn.has(cable.id)))
        (change ??= { part: 0, lines: new Map() }).lines.set(cable.id, {
          from,
          to: to ?? cable.puppet.line,
          line: from.map(point => point.clone()),
        });
    }
    wasOwn = own;
  };
  let standings: ReadonlyMap<string, Standing> = new Map(),
    wasOwn: ReadonlySet<string> = new Set(),
    close: CloseShot | null = null,
    lowest = 0;
  /** Where everything would stand, and where the camera looks from at it: that is known wherever the modules are now. */
  const arrange = ({ id, project, caseBounds, aspect, words }: FocusRequest) => {
    const size = rack.outline(id);
    if (!size) return null;
    const center = caseBounds.getCenter(new THREE.Vector3()).setZ(caseBounds.max.z + AHEAD_MM),
      neighbours = focusNeighbours(project, id, rack.outline);
    const { standings: next, shot } = focusLayout({ id, size, center, aspect, words, ...neighbours });
    const { position } = next.get(id)!,
      half = new THREE.Vector3(size.width / 2, size.height / 2, 0);
    const face = new THREE.Box3(position.clone().sub(half), position.clone().add(half));
    return { standings: next, position, close: { pose: shot, face } };
  };
  const layOut = (animated: boolean): CloseShot | null => {
    const { id } = shown!,
      arranged = arrange(shown!);
    if (!arranged) return null;
    const { position } = arranged,
      shot = arranged.close.pose;
    ({ standings, close } = arranged);
    lowest = shot.target.y - seenHeight(shot.distance) * (0.5 - LOWEST);
    layLines(animated);
    director.show('focus', { modules: standings }, animated);
    others = new Set(
      [...cables.all()]
        .filter(cable => !own.has(cable.id) && cable.instanceIds.some(other => standings.has(other)))
        .map(cable => cable.id),
    );
    beside = [...standings.keys()].filter(other => other !== id);
    together = new Set([id, ...beside]);
    bounds.makeEmpty();
    for (const [other, { position, scale }] of standings) {
      const { width, height } = rack.outline(other)!,
        half = new THREE.Vector3((width / 2) * scale, (height / 2) * scale, AROUND_MM.depth);
      bounds.expandByPoint(half.clone().add(position)).expandByPoint(half.negate().add(position));
    }
    bounds.min.y -= AROUND_MM.below;
    key.onto.copy(position);
    key.from.copy(KEY.from).multiplyScalar(shot.distance);
    key.from.setLength(Math.max(KEY.nearest, key.from.length())).add(position);
    stale = true;
    return close;
  };
  const active = () => shown !== null || director.progress('focus') > 0 || unfolded.size > 0 || seen.size > 0;

  /** Opens and closes modules. A module that isn't in focus any more is whole before it is back in the rack. */
  const unfoldAll = (seconds: number, animated: boolean): boolean => {
    let opening = false;
    if (shown && !unfolded.has(shown.id) && director.progress('focus') >= UNFOLDS_AFTER)
      unfolded.set(shown.id, { value: 0, speed: 0 });
    for (const [id, amount] of unfolded) {
      const target = shown?.id === id ? 1 : 0;
      if (amount.value === target && !amount.speed) {
        if (!target) unfolded.delete(id);
        continue;
      }
      if (animated) springStep(amount, target, SPRINGS.lift, seconds);
      else Object.assign(amount, { value: target, speed: 0 });
      unfold(id, amount.value);
      opening = true;
    }
    if (opening) raiseJacks();
    return opening;
  };
  /** Other cables of the modules in focus would hang across the picture, so they fade out. Returns whether any changes. */
  const fadeOthers = (seconds: number, animated: boolean): boolean => {
    let fading = false;
    for (const { id, puppet } of cables.all()) {
      const wanted = shown && others.has(id) ? 0 : 1,
        now = seen.get(id) ?? 1;
      if (now === wanted) continue;
      const next = animated
        ? now + Math.sign(wanted - now) * Math.min(Math.abs(wanted - now), seconds / FADE_SECONDS)
        : wanted;
      if (next === 1) seen.delete(id);
      else seen.set(id, next);
      puppet.fade(next);
      fading = true;
    }
    return fading;
  };
  const changeLines = (seconds: number): boolean => {
    if (!change) return false;
    change.part = Math.min(1, change.part + (seconds * 1000) / TIMES.travel);
    const part = glide(change.part);
    for (const [id, { from, to, line }] of change.lines) {
      line.forEach((point, index) => {
        point.copy(from[index]!).lerp(along(halfway, to, index / (line.length - 1)), part);
      });
      cables.shape(id, change.part < 1 ? line : own.has(id) ? to : null);
    }
    if (change.part === 1) change = null;
    return true;
  };
  const halfway = new THREE.Vector3();
  const forget = () => {
    own = others = wasOwn = new Set();
    beside = [];
    together = new Set();
    change = null;
    read = moving = false;
  };

  return {
    show(focus, animated) {
      if (!focus) {
        if (shown) {
          shown = null;
          director.show('focus', null, animated);
          stale = true;
          if (!animated) {
            unfoldAll(0, false);
            fadeOthers(0, false);
          }
        }
        return null;
      }
      if (!active()) readRack(focus.project);
      shown = focus;
      const shot = layOut(animated);
      if (!shot) shown = null;
      return shot;
    },
    aim: focus => arrange(focus)?.close ?? null,
    shot: () => (shown ? close : null),
    refresh(project, caseBounds, animated) {
      if (!active()) return;
      // A knob that turns moves nothing: laying out anew would count as travelling, and the words would jump.
      if (shown && lastProject && sameArrangement(lastProject, project) && shown.caseBounds.equals(caseBounds)) {
        lastProject = project;
        shown = { ...shown, project };
        // The rack has just set its modules back where they belong. Put them out again at once, as nothing travels.
        director.refresh();
        director.step(0);
        stale = true;
        return;
      }
      readRack(project);
      if (shown) {
        shown = { ...shown, project, caseBounds };
        if (!layOut(animated)) {
          shown = null;
          director.show('focus', null, false);
        }
      }
      director.refresh();
      stale = true;
    },
    active,
    travelling: () => moving,
    rehang() {
      if (!active() || !read) return;
      cables.read(lastProject!);
      readJacks();
      if (shown) layLines(false);
      stale = true;
    },
    step(seconds, animated, alone) {
      if (!read) return false;
      const opening = unfoldAll(seconds, animated),
        fading = fadeOthers(seconds, animated);
      if (!alone) {
        if (!active()) forget();
        return opening || fading;
      }
      const before = moving;
      moving = director.step(seconds);
      const changing = changeLines(seconds);
      // Once more after everything has arrived, for whoever waited for that. Whatever ends last, the cables are given back.
      if (!moving && !before && !opening && !fading && !changing && !stale && active()) return false;
      stale = false;
      updateMatrices();
      const progress = director.progress('focus');
      key.part = glide(progress);
      if (!active()) {
        cables.rest();
        forget();
        return true;
      }
      for (const cable of cables.all())
        cables.draw(cable, own.has(cable.id) || change?.lines.has(cable.id) ? glide(progress) : 0);
      return true;
    },
    focused: () => shown?.id ?? null,
    neighbours: () => beside,
    modules: () => together,
    bounds: () => bounds,
    keyLight: () => key,
    cableIds: () => own,
  };
}
