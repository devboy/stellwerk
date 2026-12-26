import * as THREE from 'three';
import { DRAW_ORDER } from './drawOrder.ts';
import { HAND_LAYER } from './hand/shadow.ts';
import { UNFOLDED_MM, type HardwarePart } from './hardwareParts.ts';
import type { ShapeLibrary } from './hardwareShapes.ts';
import type { SurfaceLibrary } from './surfaces.ts';

/** `unfolded` leads from 0 for a whole module to 1. */
/** `drawnAt` and `drawnUnfolded` are what its instances were last written from. */
type Member = {
  host: THREE.Object3D;
  parts: readonly HardwarePart[];
  locals: THREE.Matrix4[];
  unfolded: number;
  shown: boolean;
  held: boolean;
  drawnAt: THREE.Matrix4;
  drawnUnfolded: number;
  moved: boolean;
};
type Batch = { mesh: THREE.InstancedMesh; entries: { member: Member; local: THREE.Matrix4; forward: number }[] };

export type HardwareBatches = {
  object: THREE.Group;
  set(id: string, host: THREE.Object3D, parts: readonly HardwarePart[]): void;
  /** Moves the parts of a module to where these are, without building anything anew. Only for the same hardware, turned. */
  pose(id: string, parts: readonly HardwarePart[]): void;
  delete(id: string): void;
  /** Moves the parts of a module off its panel, from 0 for whole to 1. Shows with the next `sync`. */
  unfold(id: string, amount: number): void;
  /** Draws the hardware of exactly these apart, casting into the hand's shadow and not the room's. Shows with the next `sync`. */
  hold(ids: ReadonlySet<string>): void;
  /** Applies who is a member and whose host is shown, and follows hosts that moved. Host world matrices must be current. */
  sync(): void;
  dispose(): void;
};

function localMatrix(part: HardwarePart) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...part.position),
    // Leans first and then turns about the panel normal, so that a turned lever leans the turned way.
    new THREE.Quaternion().setFromEuler(new THREE.Euler(part.tilt ?? 0, 0, part.turn ?? 0, 'ZXY')),
    new THREE.Vector3(...part.scale),
  );
}

/** As the renderer has it: an object is drawn only if neither it nor anything it hangs in is hidden. */
function isShown(object: THREE.Object3D) {
  for (let at: THREE.Object3D | null = object; at; at = at.parent) if (!at.visible) return false;
  return true;
}

/**
 * Draws all rack hardware with one instanced mesh per shape and finish, however many modules share them. A module's
 * hardware is drawn exactly while its host is shown; that of a hidden one is in no batch at all.
 */
export function createHardwareBatches(shapes: ShapeLibrary, surfaces: SurfaceLibrary): HardwareBatches {
  const object = new THREE.Group();
  object.name = 'hardware-batches';
  const members = new Map<string, Member>();
  let batches: Batch[] = [];
  let stale = false;
  const world = new THREE.Matrix4();
  const color = new THREE.Color();

  const clear = () => {
    for (const { mesh } of batches) {
      object.remove(mesh);
      mesh.dispose();
    }
    batches = [];
  };
  const rebuild = () => {
    clear();
    const groups = new Map<string, { part: HardwarePart; member: Member; local: THREE.Matrix4; forward: number }[]>();
    for (const member of members.values())
      if (member.shown)
        member.parts.forEach((part, index) => {
          const key = `${part.shape}:${part.finish}:${member.held}`;
          const entry = {
            part,
            member,
            local: member.locals[index]!,
            forward: part.layer ? UNFOLDED_MM[part.layer] : 0,
          };
          const group = groups.get(key);
          if (group) group.push(entry);
          else groups.set(key, [entry]);
        });
    for (const [key, entries] of groups) {
      const { shape, finish } = entries[0]!.part,
        { held } = entries[0]!.member;
      const mesh = new THREE.InstancedMesh(shapes.get(shape), surfaces.get(finish), entries.length);
      mesh.name = `hardware:${key}`;
      const casts = !surfaces.get(finish).transparent && finish !== 'bore';
      mesh.castShadow = casts && !held;
      if (casts && held) mesh.layers.enable(HAND_LAYER);
      mesh.renderOrder = DRAW_ORDER.hardware;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // Tinted or not: a batch without colours of its own would take another shader.
      entries.forEach((entry, index) => mesh.setColorAt(index, color.setHex(entry.part.color ?? 0xffffff)));
      object.add(mesh);
      batches.push({ mesh, entries });
    }
    for (const member of members.values()) member.drawnUnfolded = NaN;
    stale = false;
  };

  return {
    object,
    set(id, host, parts) {
      members.set(id, {
        host,
        parts,
        locals: parts.map(localMatrix),
        unfolded: 0,
        shown: isShown(host),
        held: false,
        drawnAt: new THREE.Matrix4(),
        drawnUnfolded: NaN,
        moved: false,
      });
      stale = true;
    },
    pose(id, parts) {
      const member = members.get(id)!;
      // A knob or lever that stands elsewhere keeps its batch; anything else is new hardware.
      if (parts.some(({ shape, finish }, i) => shape !== member.parts[i]?.shape || finish !== member.parts[i].finish))
        return this.set(id, member.host, parts);
      member.parts = parts;
      parts.forEach((part, index) => member.locals[index]!.copy(localMatrix(part)));
      member.drawnUnfolded = NaN;
    },
    delete(id) {
      if (members.delete(id)) stale = true;
    },
    unfold(id, amount) {
      const member = members.get(id);
      if (member) member.unfolded = amount;
    },
    hold(ids) {
      for (const [id, member] of members) {
        if (member.held === ids.has(id)) continue;
        member.held = !member.held;
        stale = true;
      }
    },
    sync() {
      for (const member of members.values()) {
        const shown = isShown(member.host);
        if (shown !== member.shown) {
          member.shown = shown;
          stale = true;
        }
      }
      if (stale) rebuild();
      for (const member of members.values()) {
        const {
          host: { matrixWorld },
          unfolded,
          drawnAt,
          drawnUnfolded,
        } = member;
        member.moved = unfolded !== drawnUnfolded || !drawnAt.equals(matrixWorld);
        if (member.moved) {
          drawnAt.copy(matrixWorld);
          member.drawnUnfolded = unfolded;
        }
      }
      for (const { mesh, entries } of batches) {
        let changed = false;
        entries.forEach(
          (
            {
              member: {
                host: { matrixWorld },
                unfolded,
                moved,
              },
              local,
              forward,
            },
            index,
          ) => {
            if (!moved) return;
            world.multiplyMatrices(matrixWorld, local);
            if (unfolded && forward) {
              const { elements: to } = world,
                { elements: from } = matrixWorld,
                off = forward * unfolded;
              to[12] = to[12]! + from[8]! * off;
              to[13] = to[13]! + from[9]! * off;
              to[14] = to[14]! + from[10]! * off;
            }
            mesh.setMatrixAt(index, world);
            mesh.instanceMatrix.addUpdateRange(index * 16, 16);
            changed = true;
          },
        );
        if (changed) mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      clear();
      members.clear();
    },
  };
}
