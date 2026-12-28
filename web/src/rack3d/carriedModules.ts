import * as THREE from 'three';
import type { Row } from '../generated/contracts.ts';
import { FORWARD } from '../design/scene.ts';
import { NOWHERE, offsetsInHand, sameAim, type Aim, type ModulesInHand, type Point } from '../model/moduleInHand.ts';
import { HP_MM, PITCH_MM, SHALLOW_PITCH_MM } from '../generated/contracts.ts';
import { formatOf } from '../model/rowFormat.ts';
import { indexProject } from '../model/projectIndex.ts';
import { type SceneProps } from '../views/scene.ts';
import type { Cabinet } from './cabinet.ts';
import type { CameraRig } from './cameraRig.ts';
import { createHandBlock, heldOutline, type HandTarget, type Member } from './hand/block.ts';
import type { HeldOutline } from './hand/shadow.ts';
import { PANEL_SURFACE_Z } from './hardwareParts.ts';
import type { ModuleLayer, ModulePlace, PlacedModule } from './moduleLayer.ts';
import type { Picker } from './picker.ts';
import { createWeightedMoves, type Body, type MoveKind } from './weightedMoves.ts';
import type { SurfaceRect } from './workspaceLayout.ts';

const DEPTH_TOLERANCE_MM = 0.75;
/** How far a module is held off the place it would go into, and off one it doesn't fit in. */
const LIFT_MM = { ready: FORWARD.selected, blocked: FORWARD.landing };
/** The hand holds this far in front of what the pointer is over, within these parts of the way to what the camera looks at. */
const HELD_MM = 95,
  NEAREST = 0.55,
  FARTHEST = 1.15,
  OVER_NOTHING = 0.82;
/** How much what is held turns towards the eye, from lying as what is below it does. */
const TO_EYE = { row: 0.25, desk: 0.6 };

type DeskSlots = ReadonlyMap<string, { x: number; z: number }>;

export type CarrySurroundings = {
  modules: ModuleLayer;
  picker: Picker;
  rig: CameraRig;
  props(): SceneProps;
  cabinet(): Cabinet;
  /** Where the rack stands in the world. */
  stands(): THREE.Matrix4;
  /** The desktop beside the case, in the frame of the rack. */
  dropArea(): SurfaceRect & { topY: number };
  /** Desk positions of all gear, as it is now or if these modules were parked as well. */
  deskSlots(alsoParked?: ReadonlySet<string>): DeskSlots;
};

/** Shows the modules in the user's hand, and those that would make room for them. What a click would do is decided by the studio. */
export type CarriedModules = {
  /** Where a ray holds a module that stands in a row, measured where `aim` measures places. So what is taken and not moved stays exactly where it is, however far it comes forward when it is selected. */
  gripOn(ray: THREE.Ray, instanceId: string): Point | null;
  /** Points the hand along a ray. Returns whether anything has to be shown again. */
  aim(ray: THREE.Ray): boolean;
  /** Puts everything where the hand and the plan want it. */
  show(): void;
  /** Lets modules get to their new places. Returns whether any is still on its way. */
  step(seconds: number, animated: boolean): boolean;
  /** Everything in the hand or still on its way. */
  moving(): ReadonlySet<string>;
  /** What is off the rack and the desk, in the hand or about to land from it. Its shadows are the hand's. */
  held(): ReadonlySet<string>;
  /** Where what is held is seen now, for its shadow. */
  shadowOutline(): HeldOutline | null;
  /** Where on the desk the modules in hand would lie, as a panel to draw on. */
  landingOnDesk(instanceId: string): { object: THREE.Object3D; width: number; height: number } | null;
  /** Puts modules that are still on their way where they were going, for someone else who moves them from there. Returns whether there were any. */
  finish(): boolean;
};

/** What lies under the pointer, to hold things above it. */
type Below = { distance: number; normal: THREE.Vector3; toEye: number };

export function createCarriedModules(world: CarrySurroundings): CarriedModules {
  let moved = new Set<string>(),
    wereInHand: ReadonlySet<string> = new Set(),
    landing = new Set<string>(),
    members: Member[] = [],
    footprints = new Map<string, { object: THREE.Object3D; width: number; height: number }>();
  const moves = createWeightedMoves(),
    block = createHandBlock();

  /**
   * The hand follows the pointer unless the place was chosen some other way, such as with the arrow keys; then what it
   * holds is shown there, until the pointer moves. `reported` are the places the pointer asked for and has not seen yet.
   */
  const pointer: {
    following: boolean;
    target: HandTarget | null;
    reported: Aim[];
    drop: Aim | null;
    pointed: boolean;
  } = { following: false, target: null, reported: [], drop: null, pointed: false };

  const bodyOf = (id: string): Body | null => {
    const module = world.modules.get(id);
    return module
      ? {
          group: module.object.group,
          middle: new THREE.Vector3((module.definition.hp * HP_MM) / 2, -module.definition.panelHeightMm / 2, 0),
        }
      : null;
  };
  const gripOf = ({ grip }: ModulesInHand, { definition }: PlacedModule) =>
    grip ?? { x: (definition.hp * HP_MM) / 2, y: definition.panelHeightMm / 2 };
  const seen = (id: string) => world.modules.seen(id, new THREE.Matrix4());

  /** Where a ray meets the front of a row, in millimetres from its top left corner. */
  const onRow = (at: THREE.Ray, row: Row): (Point & { distance: number }) | null => {
    const bank = world.cabinet().bankGroups.get(row.bankId);
    if (!bank) return null;
    const local = at.clone().applyMatrix4(bank.matrixWorld.clone().invert());
    if (local.direction.z >= 0 || local.origin.z <= PANEL_SURFACE_Z) return null;
    const distance = (PANEL_SURFACE_Z - local.origin.z) / local.direction.z;
    return {
      distance,
      x: local.origin.x + local.direction.x * distance - (world.cabinet().bankLeftOffsets.get(row.bankId) ?? 0),
      y: -local.origin.y - local.direction.y * distance - row.offsetMm,
    };
  };

  /** Where the ray meets the desktop beside the case, if nothing solid is in front of it. */
  const onDesk = (at: THREE.Ray, solid: number): number | null => {
    const area = world.dropArea(),
      ray = at.clone().applyMatrix4(world.stands().clone().invert()),
      distance = (area.topY - ray.origin.y) / ray.direction.y;
    if (!(ray.direction.y < 0 && distance > 0 && solid >= distance - DEPTH_TOLERANCE_MM)) return null;
    const x = ray.origin.x + ray.direction.x * distance,
      z = ray.origin.z + ray.direction.z * distance;
    return x >= area.minX && x <= area.maxX && z >= area.minZ && z <= area.maxZ ? distance : null;
  };

  const aimAt = (at: THREE.Ray, hand: ModulesInHand, leader: PlacedModule): { aim: Aim; below: Below | null } => {
    const { modules, picker } = world,
      { project } = world.props().rack!;
    const solid = picker.blockerDistance(at),
      surfaces = picker.surfaces(at),
      grip = gripOf(hand, leader),
      own = new Set([...hand.ids, ...moved]),
      table = onDesk(at, solid);
    let best: { aim: Aim; distance: number } | null = null,
      rail: Below | null = null;
    for (const row of project.case.rows) {
      const met = onRow(at, row);
      if (!met || met.distance >= (rail?.distance ?? Infinity) || solid < met.distance - DEPTH_TOLERANCE_MM) continue;
      const { x, y, distance } = met;
      // Beyond the ends of a row one still aims at it, unless the desk is there.
      const beyond = table === null ? leader.definition.hp * HP_MM : 0;
      if (y < 0 || y > row.pitchMm || x < -beyond || x > row.capacityHp * HP_MM + beyond) continue;
      rail = {
        distance,
        normal: new THREE.Vector3(0, 0, 1).transformDirection(world.cabinet().bankGroups.get(row.bankId)!.matrixWorld),
        toEye: TO_EYE.row,
      };
      const covered = surfaces.some(({ panel, distance: nearer }) => {
        const place = modules.get(panel.instanceId)?.place;
        return (
          nearer < distance - DEPTH_TOLERANCE_MM &&
          !own.has(panel.instanceId) &&
          !(place?.kind === 'row' && place.row.id === row.id)
        );
      });
      const xHp = Math.max(0, Math.min(row.capacityHp - leader.definition.hp, Math.round((x - grip.x) / HP_MM)));
      if (!covered) best = { aim: { on: 'row', rowId: row.id, xHp }, distance };
    }
    const below =
      rail ??
      (table !== null
        ? { distance: table, normal: new THREE.Vector3(0, 1, 0), toEye: TO_EYE.desk }
        : Number.isFinite(solid)
          ? { distance: solid, normal: at.direction.clone().negate(), toEye: 1 }
          : null);
    return { aim: best?.aim ?? (table !== null ? { on: 'desk' } : NOWHERE), below };
  };

  /** How what is held hangs for a pointer ray: in front of what is below, turned from lying like it towards the eye. */
  const targetFor = (ray: THREE.Ray, below: Below | null): HandTarget => {
    const { camera, pose } = world.rig,
      along = ray.direction.clone().transformDirection(camera.matrixWorldInverse),
      far = pose().distance;
    const axis = below ? below.distance * -along.z - HELD_MM : far * OVER_NOTHING;
    const toEye = ray.direction.clone().negate(),
      normal = (below?.normal.clone() ?? toEye.clone()).lerp(toEye, below?.toEye ?? 1).normalize();
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(normal, -normal.y).normalize(),
      right = new THREE.Vector3().crossVectors(up, normal);
    return {
      across: along.x / -along.z,
      up: along.y / -along.z,
      depth: THREE.MathUtils.clamp(axis, far * NEAREST, far * FARTHEST),
      turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal)),
    };
  };

  /** The modules in hand as they stand in the block, measured from the point where the leader is held. */
  const membersOf = (hand: ModulesInHand, leader: PlacedModule): Member[] => {
    const grip = gripOf(hand, leader),
      pitch = formatOf(leader.definition) ? SHALLOW_PITCH_MM : PITCH_MM;
    return [...offsetsInHand(world.props().rack!.project, hand)].flatMap(([id, { rows, hp }]) => {
      const module = world.modules.get(id);
      if (!module) return [];
      const { definition } = module;
      return [
        {
          id,
          x: hp * HP_MM - grip.x,
          y: grip.y - rows * pitch,
          row: rows,
          hp: definition.hp,
          width: definition.hp * HP_MM,
          height: definition.panelHeightMm,
        },
      ];
    });
  };

  /** The held point of the leader seen as it is, which is where a hand that nothing has moved yet holds it. */
  const targetAsSeen = (hand: ModulesInHand, leader: PlacedModule): HandTarget => {
    const grip = gripOf(hand, leader),
      point = new THREE.Vector3(grip.x, -grip.y, 0).applyMatrix4(seen(hand.leader)),
      { camera } = world.rig;
    const toward = point.sub(camera.position),
      distance = toward.length(),
      ray = new THREE.Ray(camera.position, toward.normalize());
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(seen(hand.leader));
    return targetFor(ray, { distance, normal, toEye: TO_EYE.row });
  };

  /** Desk positions of the modules in hand and of all others, if the plan puts them there. */
  const followDrop = (hand: ModulesInHand) => {
    const drop = world.props().rack?.drop;
    if (drop && !(pointer.drop && sameAim(pointer.drop, drop.aim))) {
      const asked = pointer.reported.findIndex(aim => sameAim(aim, drop.aim));
      if (asked >= 0) pointer.reported = pointer.reported.slice(asked);
      // A pick-up starts where the module is, and stays under the pointer from there.
      else pointer.following = pointer.drop === null && (pointer.pointed || (!hand.added.length && !drop.changes));
      pointer.drop = drop.aim;
    }
    if (!drop || drop.aim.on === 'nowhere') pointer.following = true;
  };

  /** What is selected comes out of the rack a little. */
  const selectedForward = (): [string, ModulePlace][] => {
    const rack = world.props().rack;
    if (!rack) return [];
    const { selectedIds, selectedInstanceId } = rack;
    return [...selectedIds].flatMap((id): [string, ModulePlace][] => {
      const place = world.modules.get(id)?.place;
      return place && (place.kind === 'row' || place.kind === 'desk')
        ? [[id, { ...place, lift: id === selectedInstanceId ? FORWARD.selected : FORWARD.companion }]]
        : [];
    });
  };

  const footprintsAt = (ids: readonly string[], slots: DeskSlots) =>
    new Map(
      ids.flatMap(id => {
        const slot = slots.get(id),
          definition = world.modules.get(id)?.definition;
        if (!slot || !definition) return [];
        const object = new THREE.Object3D();
        object.rotation.x = -Math.PI / 2;
        object.position.set(slot.x, world.dropArea().topY + 0.5, slot.z);
        object.applyMatrix4(world.stands());
        object.updateMatrixWorld();
        return [[id, { object, width: definition.hp * HP_MM, height: definition.panelHeightMm }] as const];
      }),
    );

  const airOf = (frames: [string, THREE.Matrix4][]): [string, ModulePlace][] =>
    frames.map(([id, frame]) => [id, { kind: 'air', frame }]);

  const placesInHand = (): { places: [string, ModulePlace][] } => {
    const { project, modulesInHand: hand = null, drop } = world.props().rack ?? {},
      leader = hand && world.modules.get(hand.leader);
    footprints = new Map();
    if (!project || !hand || !leader) return { places: selectedForward() };
    followDrop(hand);
    members = membersOf(hand, leader);
    pointer.target ??= targetAsSeen(hand, leader);
    const inBlock = new Set(hand.ids),
      slots = drop?.aim.on === 'desk' && !drop.error ? world.deskSlots(inBlock) : undefined;
    if (slots) footprints = footprintsAt(hand.ids, slots);
    const others: [string, ModulePlace][] = slots
      ? [...slots].filter(([id]) => !inBlock.has(id)).map(([id, { x, z }]) => [id, { kind: 'desk', x, z }])
      : [];
    const { rows } = indexProject(project);
    const inRows = (drop?.aim.on === 'row' ? drop.placements : []).flatMap(
      ({ instanceId, rowId, xHp }): [string, ModulePlace][] => {
        const row = rows.get(rowId),
          lift = inBlock.has(instanceId) ? (drop!.error ? LIFT_MM.blocked : LIFT_MM.ready) : 0;
        return row ? [[instanceId, { kind: 'row', row, xHp, lift }]] : [];
      },
    );
    const offered = !pointer.following && (slots || inRows.some(([id]) => inBlock.has(id)));
    if (offered) {
      block.release();
      const onDeskPlaces: [string, ModulePlace][] = slots
        ? hand.ids.flatMap(id => {
            const slot = slots.get(id);
            return slot ? [[id, { kind: 'desk', ...slot, lift: LIFT_MM.ready }]] : [];
          })
        : [];
      return { places: [...others, ...onDeskPlaces, ...inRows] };
    }
    if (!block.empty) block.hold(members, hand.leader, gripOf(hand, leader), pointer.target!, world.rig.camera, seen);
    return { places: [...others, ...inRows.filter(([id]) => !inBlock.has(id))] };
  };

  return {
    gripOn(at, instanceId) {
      const { place, definition } = world.modules.get(instanceId) ?? {},
        met = place?.kind === 'row' ? onRow(at, place.row) : null;
      if (!met || place?.kind !== 'row') return null;
      const x = met.x - place.xHp * HP_MM;
      return x >= 0 && x <= definition!.hp * HP_MM && met.y >= 0 && met.y <= place.row.pitchMm ? { x, y: met.y } : null;
    },
    aim(ray) {
      const { modulesInHand: hand, drop } = world.props().rack ?? {},
        { onAim } = world.props(),
        leader = hand && world.modules.get(hand.leader);
      if (!hand || !leader) return false;
      const { aim, below } = aimAt(ray, hand, leader),
        target = targetFor(ray, below),
        first = !pointer.pointed;
      pointer.target = target;
      pointer.pointed = true;
      // The first movement of the pointer takes what was held elsewhere on from where it is.
      if (first && !block.empty) block.retake(target, world.rig.camera);
      const took = !pointer.following;
      pointer.following = true;
      if (!drop || !sameAim(drop.aim, aim)) {
        pointer.reported.push(aim);
        onAim(aim);
        return true;
      }
      return took;
    },
    show() {
      const hand = world.props().rack?.modulesInHand ?? null,
        inHand = new Set(hand?.ids);
      // Where they are seen now, before anything is put anywhere else.
      const { places } = placesInHand(),
        at = new Map(places),
        inBlock = new Set(!hand ? [] : pointer.following ? members.map(({ id }) => id) : []);
      const next = new Set([...at.keys(), ...inBlock]),
        touched = new Set([...moved, ...next]);
      for (const id of touched) {
        const body = bodyOf(id);
        if (body && !(inBlock.has(id) && !block.empty)) moves.leaves(id, body);
      }
      if (hand && inBlock.size && block.empty)
        block.hold(
          members,
          hand.leader,
          gripOf(hand, world.modules.get(hand.leader)!),
          pointer.target!,
          world.rig.camera,
          seen,
        );
      if (!inBlock.size && !block.empty) block.release();
      for (const id of inBlock) moves.release(id);
      world.modules.restore(moved);
      moved = next;
      for (const [id, place] of at) world.modules.preview(id, place);
      for (const [id, place] of airOf(block.frames(world.rig.camera))) world.modules.preview(id, place);
      // What has just been let go comes down, and keeps the hand's shadow until it is down.
      if (!hand && pointer.target) {
        landing = new Set(wereInHand);
        pointer.target = pointer.drop = null;
        pointer.reported = [];
        pointer.pointed = pointer.following = false;
      }
      if (hand) wereInHand = inHand;
      const kindOf = (id: string): MoveKind => (inHand.has(id) ? 'offered' : landing.has(id) ? 'lands' : 'slides');
      for (const id of touched) {
        const body = inBlock.has(id) ? null : bodyOf(id);
        if (body) moves.placed(id, body, kindOf(id), at.has(id));
      }
    },
    step(seconds, animated) {
      const moving = moves.step(seconds, animated),
        { modulesInHand } = world.props().rack ?? {};
      const hung =
        !!modulesInHand && !!pointer.target && block.step(seconds, pointer.target, world.rig.camera, animated);
      if (landing.size) {
        const onTheWay = new Set(moves.onTheWay());
        landing = new Set([...landing].filter(id => onTheWay.has(id)));
      }
      return moving || hung;
    },
    moving: () => new Set([...(world.props().rack?.modulesInHand?.ids ?? []), ...moves.onTheWay()]),
    held: () => new Set([...(world.props().rack?.modulesInHand?.ids ?? []), ...landing]),
    shadowOutline() {
      const inHand = world.props().rack?.modulesInHand?.ids;
      const all = inHand
        ? members
        : [...landing].flatMap(id => {
            const definition = world.modules.get(id)?.definition;
            return definition
              ? [
                  {
                    id,
                    x: 0,
                    y: 0,
                    row: 0,
                    hp: definition.hp,
                    width: definition.hp * HP_MM,
                    height: definition.panelHeightMm,
                  },
                ]
              : [];
          });
      return heldOutline(all, seen);
    },
    landingOnDesk: id => footprints.get(id) ?? null,
    finish() {
      landing.clear();
      return moves.finish();
    },
  };
}
