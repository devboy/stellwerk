import * as THREE from 'three';
import { RINGS, SIDES, type CableLook } from './cableBody.ts';
import {
  createCableFinish,
  createSilhouette,
  drawnSeeThrough,
  PAINT_TEXELS,
  paintedPerPart,
  writePaint,
  type CablePaint,
} from './cableFinish.ts';
import type { ContactShadows } from './contactShadows.ts';
import { DRAW_ORDER } from './drawOrder.ts';
import { PLUG_KINDS, type PlugKind, type PlugShapes } from './plugShapes.ts';

/**
 * Draws all cables that look like any other with one call for their sheaths and one for each part of their plugs, those
 * that are solid apart from those that are seen through.
 */
export type CableBatch = {
  /** Follows its cables whenever the world matrices below it are brought up to date, which every picture does first. */
  object: THREE.Object3D;
  /** Takes a cable on. The returned function lets it go again. */
  add(cable: CableLook): () => void;
  /** A mesh of each kind it draws with, for building the shaders before there is a cable. */
  samples(): readonly THREE.Object3D[];
  dispose(): void;
};

/** Sizes grow ahead of the cables, so that a new one seldom means new buffers. */
const FIRST_ROOM = 16,
  GROWTH = 1.5;
const roomFor = (count: number) => Math.ceil(Math.max(FIRST_ROOM, count * GROWTH));
/** Floats that one cable's paint takes. */
const PAINT = PAINT_TEXELS * 4;
const SHEATH_VERTICES = (RINGS + 1) * (SIDES + 1);

type Member = {
  cable: CableLook;
  /** Where the batch draws it now, if it does. */
  plugs: Tier | null;
  jacket: Tier | null;
  version: number;
  /** Where its sheath is among the others, and what of it is written there. */
  slot: number;
  shape: number;
  shade: number;
  painted: number;
};

const drawn = <Mesh extends THREE.Mesh>(mesh: Mesh, order: number) => {
  mesh.renderOrder = order;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  // Only a copy for the eyes; the cables themselves are what can be pointed at.
  mesh.raycast = () => {};
  return mesh;
};

const changing = (array: Float32Array | Uint8Array, size: number, normalized = false) =>
  new THREE.BufferAttribute(array, size, normalized).setUsage(THREE.DynamicDrawUsage);

/** The sheaths of all cables, one after the other in one geometry, each in a slot of its own. */
function createSheaths(material: THREE.Material, paints: { value: THREE.DataTexture | null }, veil: Veil | null) {
  const object = new THREE.Group();
  const members: Member[] = [];
  let mesh: THREE.Mesh | null = null,
    silhouette: THREE.Mesh | null = null,
    room = 0,
    repainted = false;
  const meshOf = (geometry: THREE.BufferGeometry, own: THREE.Material, order: number) =>
    drawn(new THREE.Mesh(geometry, own), order);

  /** New buffers for more sheaths, each joined like this one. */
  const grow = (joined: ArrayLike<number>) => {
    room = roomFor(members.length);
    const geometry = new THREE.BufferGeometry(),
      indices = new Uint32Array(room * joined.length);
    for (let slot = 0; slot < room; slot += 1)
      for (let index = 0; index < joined.length; index += 1)
        indices[slot * joined.length + index] = slot * SHEATH_VERTICES + joined[index]!;
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    for (const name of ['position', 'normal', 'cableTangent'])
      geometry.setAttribute(name, changing(new Float32Array(room * SHEATH_VERTICES * 3), 3));
    geometry.setAttribute('cableShade', changing(new Uint8Array(room * SHEATH_VERTICES), 1, true));
    paints.value?.dispose();
    paints.value = new THREE.DataTexture(
      new Float32Array(room * PAINT),
      PAINT_TEXELS,
      room,
      THREE.RGBAFormat,
      THREE.FloatType,
    );
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      if (silhouette) silhouette.geometry = geometry;
    } else {
      object.add((mesh = meshOf(geometry, material, veil ? DRAW_ORDER.seeThrough : DRAW_ORDER.cable)));
      if (veil) object.add((silhouette = meshOf(geometry, veil.sheaths, DRAW_ORDER.seeThrough - 1)));
    }
    for (const member of members)
      if (member.jacket?.sheaths === sheaths) member.shape = member.shade = member.painted = -1;
  };
  const copy = (from: THREE.BufferGeometry, name: string, slot: number) => {
    const source = from.getAttribute(name) as THREE.BufferAttribute,
      into = mesh!.geometry.getAttribute(name) as THREE.BufferAttribute,
      at = slot * SHEATH_VERTICES * into.itemSize;
    into.array.set(source.array, at);
    into.addUpdateRange(at, source.array.length);
    into.needsUpdate = true;
  };

  const sheaths = {
    object,
    add(member: Member) {
      member.slot = members.push(member) - 1;
      member.shape = member.shade = member.painted = -1;
      if (members.length > room) grow(member.cable.jacket.index!.array);
    },
    remove(member: Member) {
      const last = members.pop()!;
      if (last === member) return;
      members[member.slot] = last;
      last.slot = member.slot;
      last.shape = last.shade = last.painted = -1;
    },
    /** Takes over what has changed of one sheath. */
    write(member: Member) {
      const { cable, slot } = member,
        { jacket } = cable,
        shape = (jacket.getAttribute('position') as THREE.BufferAttribute).version,
        shade = (jacket.getAttribute('cableShade') as THREE.BufferAttribute).version;
      if (shape !== member.shape) {
        member.shape = shape;
        for (const name of ['position', 'normal', 'cableTangent']) copy(jacket, name, slot);
      }
      if (shade !== member.shade) {
        member.shade = shade;
        copy(jacket, 'cableShade', slot);
      }
      if (cable.version !== member.painted) {
        member.painted = cable.version;
        writePaint(cable.paint, paints.value!.image.data as Float32Array, slot * PAINT);
        repainted = true;
      }
    },
    flush() {
      mesh?.geometry.setDrawRange(0, members.length * (mesh.geometry.index!.count / room));
      if (repainted) paints.value!.needsUpdate = true;
      repainted = false;
    },
    samples: () =>
      [material, ...(veil ? [veil.sheaths] : [])].map(own => new THREE.Mesh(new THREE.BufferGeometry(), own)),
    dispose() {
      mesh?.geometry.dispose();
      paints.value?.dispose();
    },
  };
  return sheaths;
}

type Instances = { mesh: THREE.InstancedMesh; extra: { needsUpdate: boolean }; values: Float32Array };

/** Instances of one part, written anew whenever any of them changes. With a `veil` their depth is laid down first. */
function createPool(create: (room: number) => Instances, veil: THREE.Material | null = null) {
  const object = new THREE.Group();
  let made: Instances | null = null,
    silhouette: THREE.InstancedMesh | null = null,
    spare: Instances | null = null,
    room = 0,
    most = 0,
    count = 0;
  const release = (instances: Instances | null) => {
    instances?.mesh.geometry.dispose();
    instances?.mesh.dispose();
  };
  const ghost = ({ mesh }: Instances) => {
    const shadowed = drawn(new THREE.InstancedMesh(mesh.geometry, veil!, mesh.count), DRAW_ORDER.seeThrough - 1);
    shadowed.instanceMatrix = mesh.instanceMatrix;
    return shadowed;
  };
  return {
    object,
    /** Starts over; no more than `limit` will follow. */
    begin(limit: number) {
      most = limit;
      count = 0;
    },
    /** Places one more. Returns where its own values go. */
    push(place: THREE.Matrix4): { values: Float32Array; index: number } {
      if (!made || most > room) {
        release(made);
        object.clear();
        made = create((room = roomFor(most)));
        object.add(made.mesh);
        if (veil) object.add((silhouette = ghost(made)));
      }
      made.mesh.setMatrixAt(count, place);
      return { values: made.values, index: count++ };
    },
    end() {
      if (!made) return;
      made.mesh.count = count;
      if (silhouette) silhouette.count = count;
      made.mesh.instanceMatrix.needsUpdate = made.extra.needsUpdate = true;
    },
    samples() {
      spare ??= create(1);
      return veil ? [spare.mesh, ghost(spare)] : [spare.mesh];
    },
    dispose() {
      release(made);
      release(spare);
      object.clear();
    },
  };
}

/** Depth first, for sheaths and for instanced parts, which take a material each. */
type Veil = { sheaths: THREE.Material; parts: THREE.Material };

/** All that is alike in being solid, or in being seen through. */
function createTier(shapes: PlugShapes, veil: Veil | null) {
  const finish = createCableFinish(),
    paints: { value: THREE.DataTexture | null } = { value: null };
  paintedPerPart(finish, paints, SHEATH_VERTICES);
  if (veil) drawnSeeThrough(finish);

  const painted = (shape: THREE.BufferGeometry, material: THREE.Material) =>
    createPool(room => {
      // A copy, as what tells one instance from another belongs to the geometry.
      const geometry = shape.clone(),
        values = new THREE.InstancedInterleavedBuffer(new Float32Array(room * PAINT), PAINT).setUsage(
          THREE.DynamicDrawUsage,
        );
      geometry.setAttribute('cablePaint', new THREE.InterleavedBufferAttribute(values, 4, 0));
      geometry.setAttribute('cableShine', new THREE.InterleavedBufferAttribute(values, 4, 4));
      const mesh = drawn(
        new THREE.InstancedMesh(geometry, material, room),
        veil ? DRAW_ORDER.seeThrough : DRAW_ORDER.cable,
      );
      return { mesh, extra: values, values: values.array as Float32Array };
    }, veil?.parts);
  const plugParts = (shape: PlugShapes['straight']) => ({
    body: painted(shape.body, finish.moulding),
    metal: painted(shape.metal, finish.metal),
  });
  const straight = plugParts(shapes.straight),
    stackable = plugParts(shapes.stackable),
    others = Object.fromEntries(PLUG_KINDS.map(kind => [kind, plugParts(shapes.others[kind])])) as Record<
      PlugKind,
      typeof straight
    >,
    contact = painted(shapes.contact, finish.metal);
  const pools = [
    ...[straight, stackable, ...Object.values(others)].flatMap(({ body, metal }) => [body, metal]),
    contact,
  ];
  const sheaths = createSheaths(finish.jacket, paints, veil);
  return {
    objects: [sheaths.object, ...pools.map(pool => pool.object)],
    sheaths,
    straight,
    stackable,
    others,
    contact,
    pools,
    samples: () => [...sheaths.samples(), ...[straight.body, straight.metal].flatMap(pool => pool.samples())],
    dispose() {
      sheaths.dispose();
      for (const pool of pools) pool.dispose();
      for (const material of [finish.jacket, finish.moulding, finish.metal]) material.dispose();
    },
  };
}
type Tier = ReturnType<typeof createTier>;

export function createCableBatch(shapes: PlugShapes, contacts: ContactShadows): CableBatch {
  const veil = { sheaths: createSilhouette(), parts: createSilhouette() };
  const solid = createTier(shapes, null),
    seeThrough = createTier(shapes, veil),
    tiers = [solid, seeThrough];
  const shadows = createPool(room => {
    const { mesh, strength } = contacts.plugs(room);
    mesh.raycast = () => {};
    mesh.frustumCulled = false;
    return { mesh, extra: strength, values: strength.array as Float32Array };
  });
  const pools = [...tiers.flatMap(tier => tier.pools), shadows];

  const members = new Set<Member>();
  /** Whether plugs have to be written anew. */
  let stale = false;

  const paintOne = (pool: ReturnType<typeof createPool>, place: THREE.Matrix4, paint: CablePaint) => {
    const { values, index } = pool.push(place);
    writePaint(paint, values, index * PAINT);
  };
  const writePlugs = () => {
    for (const pool of pools) pool.begin(members.size * 2);
    for (const { cable, plugs } of members) {
      if (!plugs) continue;
      for (const plug of cable.plugs) {
        const kind = plug.kind ? plugs.others[plug.kind] : plug.stackable ? plugs.stackable : plugs.straight;
        paintOne(kind.body, plug.place, cable.paint);
        paintOne(kind.metal, plug.place, cable.paint);
        if (plug.contact) paintOne(plugs.contact, plug.place, cable.paint);
        if (plug.shadow <= 0.01) continue;
        const { values, index } = shadows.push(plug.shadowPlace);
        values[index] = plug.shadow;
      }
    }
    for (const pool of pools) pool.end();
  };
  const release = (member: Member) => {
    member.jacket?.sheaths.remove(member);
    if (member.plugs) stale = true;
    member.plugs = member.jacket = null;
    member.cable.drawTogether(false, false);
  };
  const sync = () => {
    for (const member of members) {
      const { cable } = member,
        shown = cable.object.visible && !!cable.object.parent,
        tier = cable.seeThrough ? seeThrough : solid,
        plugs = shown && cable.plugsAlike ? tier : null,
        jacket = shown && cable.jacketAlike ? tier : null;
      if (plugs !== member.plugs || (plugs && cable.version !== member.version)) stale = true;
      if (plugs !== member.plugs || jacket !== member.jacket) cable.drawTogether(!!plugs, !!jacket);
      if (jacket !== member.jacket) {
        member.jacket?.sheaths.remove(member);
        member.jacket = jacket;
        jacket?.sheaths.add(member);
      }
      member.plugs = plugs;
      member.version = cable.version;
    }
    for (const member of members) member.jacket?.sheaths.write(member);
    for (const tier of tiers) tier.sheaths.flush();
    if (stale) writePlugs();
    stale = false;
  };

  const object = new THREE.Group();
  object.name = 'cable-batch';
  object.add(...tiers.flatMap(tier => tier.objects), shadows.object);
  const update = object.updateMatrixWorld.bind(object);
  object.updateMatrixWorld = force => {
    sync();
    update(force);
  };

  return {
    object,
    add(cable) {
      const member: Member = {
        cable,
        plugs: null,
        jacket: null,
        version: -1,
        slot: -1,
        shape: -1,
        shade: -1,
        painted: -1,
      };
      members.add(member);
      return () => {
        if (members.delete(member)) release(member);
      };
    },
    samples: () => [...tiers.flatMap(tier => tier.samples()), ...shadows.samples()],
    dispose() {
      members.clear();
      for (const tier of tiers) tier.dispose();
      shadows.dispose();
      veil.sheaths.dispose();
      veil.parts.dispose();
    },
  };
}
