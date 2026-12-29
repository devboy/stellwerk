import * as THREE from 'three';
import { createSmoothLine } from './smoothLine.ts';
import type { Point3, RopeEnd } from '../hardware/rope.ts';
import { STEPPED_BACK } from '../design/scene.ts';
import { toneOf } from '../model/cableColor.ts';
import { createCableFinish, createSilhouette, type CablePaint } from './cableFinish.ts';
import type { CableAnchor } from './cableRoute.ts';
import type { CableRims, RimLook } from './cableRim.ts';
import type { ContactShadows } from './contactShadows.ts';
import { DRAW_ORDER } from './drawOrder.ts';
import { plugKind, PLUG_TAIL, STACK_LEAD_MM, type PlugKind, type PlugShapes } from './plugShapes.ts';

/** A cable as it is drawn: a jacket along any line, with a plug at either end. It knows nothing about how it hangs. */
export type CableBody = {
  object: THREE.Group;
  /** The middle of the jacket, ring by ring, as last drawn. */
  readonly centers: readonly THREE.Vector3[];
  /** Counts the times its shape has changed. */
  readonly revision: number;
  /** How solid its sheath is, from 1 to 0. */
  readonly opacity: number;
  /** Darkens the sides of the jacket that something presses on: per ring, the way to it and how close it is from 0 to 1. */
  press(pressed: Float32Array): void;
  /** What can be seen of the plug at its start or end. */
  plugMeshes(end: 'start' | 'end'): readonly THREE.Mesh[];
  /** Draws the jacket along the points and puts the plugs onto their anchors. `lifts` hold them off, in millimetres. */
  pose(points: readonly Point3[], ends: readonly [CableAnchor, CableAnchor], lifts?: readonly [number, number]): void;
  style(color: string): void;
  /** Lets the cable step back behind others that matter more right now: 1 stands out, 0 is see-through. */
  emphasis(level: number): void;
  /** Keeps it in the light from end to end while the rack around it is in dusk. */
  inLight(kept: boolean): void;
  /** Lets it shine in its own colour, from 0 for not at all. */
  glow(strength: number): void;
  /** Fades the whole cable, from 1 for solid to 0. */
  fade(opacity: number): void;
  rim(look: RimLook | null): void;
  /** Draws the jacket in another material, with a wider shell around it. Null gives it its own look again. */
  dress(coat: CableCoat | null): void;
  look: CableLook;
  dispose(): void;
};

export type CableCoat = { jacket: THREE.Material; halo: THREE.Material };

/** What one plug shows. */
export type PlugLook = {
  /** Where it and the shadow under it are, in the space of the cable. */
  place: THREE.Matrix4;
  shadowPlace: THREE.Matrix4;
  stackable: boolean;
  /** Set where it is not a 3.5 mm plug. */
  kind: PlugKind | null;
  /** Whether the contact below it can be seen. */
  contact: boolean;
  /** How dark it makes the panel around it, from 0 to 1. */
  shadow: number;
};

/** What it takes to draw a cable along with all the others that look like any other. */
export type CableLook = {
  object: THREE.Object3D;
  /** `position`, `normal`, `cableTangent` and `cableShade`; each counts its own changes. */
  jacket: THREE.BufferGeometry;
  plugs: readonly PlugLook[];
  paint: CablePaint;
  /** Counts the changes of everything here but the jacket. */
  readonly version: number;
  readonly seeThrough: boolean;
  /** Whether nothing sets the plugs apart from those of other cables, and likewise the jacket. */
  readonly plugsAlike: boolean;
  readonly jacketAlike: boolean;
  /** Leaves these to whoever draws them with others, or draws them itself again. */
  drawTogether(plugs: boolean, jacket: boolean): void;
};

/** Cameras see layer 0 only. What a cable leaves to be drawn with others goes here, and still casts shadows and is pointed at. */
export const DRAWN_TOGETHER = 3;

/** How much of its colour a cable that is kept in the light shows even in full shadow. */
const FILL = 0.16;
export const RINGS = 112;
export const SIDES = 10;
/** Cosine and sine for each point around the jacket. */
const AROUND = Float64Array.from({ length: (SIDES + 1) * 2 }, (_, index) =>
  (index % 2 ? Math.sin : Math.cos)(((index >> 1) / SIDES) * Math.PI * 2),
);
export const JACKET_RADIUS = 1.75;
/** A clip lead is a single thin wire. */
const THIN = 0.62;
/** A cable that carries many wires, as HDMI does, is thicker. */
const THICK = 1.45;
const PLUG_INSERTION = 1.2;
const axisY = new THREE.Vector3(0, 1, 0);

/** How thick the cable is that runs between these two ends. */
export function jacketRadius(ends: readonly Pick<CableAnchor, 'socket'>[]): number {
  const kinds = ends.map(end => plugKind(end.socket));
  return (
    JACKET_RADIUS *
    (kinds.some(kind => kind?.startsWith('hdmi')) ? THICK : kinds.every(kind => kind === 'clip') ? THIN : 1)
  );
}

const unit = (direction: THREE.Vector3) =>
  direction.lengthSq() > 1e-12 ? direction.clone().normalize() : axisY.clone();

/** How far from a plug the jacket is shaded by it, and how much right where it comes out. */
const AT_PLUG = { reach: 12, shade: 0.7 };

/** Where the jacket leaves a plug that sits on this anchor, and in which direction. */
export function plugTail(
  { position, normal, exit, socket }: CableAnchor,
  lift = 0,
  into: CableAnchor = { position: new THREE.Vector3(), normal: new THREE.Vector3() },
): CableAnchor {
  const kind = plugKind(socket),
    { up: height, out } = PLUG_TAIL[kind ?? (exit ? 'stackable' : 'straight')];
  if (normal.lengthSq() > 1e-12) into.normal.copy(normal).normalize();
  else into.normal.copy(axisY);
  into.position.copy(position).addScaledVector(into.normal, height - PLUG_INSERTION + lift);
  into.lead = undefined;
  if (exit && !kind) {
    into.lead = STACK_LEAD_MM;
    into.position.addScaledVector(exit, out);
  }
  return into;
}

/** Where a rope takes over from a plug that sits on this. */
export function ropeEnd(anchor: CableAnchor, lift = 0): RopeEnd {
  const { position, normal } = plugTail(anchor, lift);
  return { at: position, direction: normal };
}

const silhouette = createSilhouette();

export function createCableBody(shapes: PlugShapes, rims: CableRims, contacts: ContactShadows): CableBody {
  const object = new THREE.Group(),
    whole = new THREE.Group();
  object.add(whole);
  object.name = 'patch-cable';
  const positions = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * (SIDES + 1) * 3), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const normals = new THREE.BufferAttribute(new Float32Array(positions.array.length), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const indices: number[] = [];
  for (let ring = 0; ring < RINGS; ring += 1)
    for (let side = 0; side < SIDES; side += 1) {
      const a = ring * (SIDES + 1) + side,
        b = a + SIDES + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('normal', normals);
  // Millimetres from the start, so that what travels along a jacket goes evenly however its points are spread.
  const alongs = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * (SIDES + 1)), 1).setUsage(
    THREE.DynamicDrawUsage,
  );
  geometry.setAttribute('cableAlong', alongs);
  const tangents = new THREE.BufferAttribute(new Float32Array(positions.array.length), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const shades = new THREE.BufferAttribute(new Uint8Array((RINGS + 1) * (SIDES + 1)), 1, true).setUsage(
    THREE.DynamicDrawUsage,
  );
  geometry.setAttribute('cableTangent', tangents);
  geometry.setAttribute('cableShade', shades);
  geometry.setIndex(indices);
  const finish = createCableFinish(),
    { jacket, moulding, metal } = finish;
  const solids: THREE.Mesh[] = [],
    silhouettes: THREE.Mesh[] = [];
  let rimMeshes: THREE.Mesh[] = [],
    halo: THREE.Mesh | undefined;

  const add = (parent: THREE.Object3D, shape: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(shape, material),
      shadowed = new THREE.Mesh(shape, silhouette);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.renderOrder = DRAW_ORDER.cable;
    shadowed.renderOrder = DRAW_ORDER.seeThrough - 1;
    shadowed.visible = false;
    parent.add(mesh, shadowed);
    solids.push(mesh);
    silhouettes.push(shadowed);
    return mesh;
  };
  const span = add(whole, geometry, jacket);
  span.name = 'cable-span';
  span.frustumCulled = silhouettes[0]!.frustumCulled = false;
  const plugs = (['start', 'end'] as const).map(name => {
    const plug = new THREE.Group();
    plug.name = `cable-plug:${name}`;
    const kinds = { straight: new THREE.Group(), stackable: new THREE.Group() };
    for (const kind of ['straight', 'stackable'] as const) {
      add(kinds[kind], shapes[kind].body, moulding);
      add(kinds[kind], shapes[kind].metal, metal);
      plug.add(kinds[kind]);
    }
    const contact = add(plug, shapes.contact, metal);
    contact.visible = false;
    const shadow = contacts.plug();
    // Just above the panel the plug's jack is in.
    shadow.position.y = PLUG_INSERTION - 1.7;
    shadow.updateMatrix();
    plug.add(shadow);
    whole.add(plug);
    const look: PlugLook = {
      place: plug.matrix,
      shadowPlace: new THREE.Matrix4(),
      stackable: false,
      kind: null,
      contact: false,
      shadow: 1,
    };
    /** The other plugs are built once a jack asks for one. */
    const others = new Map<PlugKind, THREE.Group>();
    return { plug, kinds, others, contact, shadow, look, seated: 1 };
  });
  const otherOf = ({ plug, others }: (typeof plugs)[number], kind: PlugKind) => {
    let group = others.get(kind);
    if (!group) {
      group = new THREE.Group();
      add(group, shapes.others[kind].body, moulding);
      add(group, shapes.others[kind].metal, metal);
      plug.add(group);
      others.set(kind, group);
    }
    return group;
  };

  const centers = Array.from({ length: RINGS + 1 }, () => new THREE.Vector3());
  const line = createSmoothLine(RINGS + 1),
    spoke = new THREE.Vector3(),
    basis = new THREE.Matrix4();
  const at = positions.array as Float32Array,
    facing = normals.array as Float32Array,
    going = tangents.array as Float32Array;
  let revision = 0;

  /** How much of the light the plugs at the ends and whatever presses on the jacket keep from each point. */
  const shade = (pressed?: Float32Array) => {
    const long = alongs.array as Float32Array,
      into = shades.array as Uint8Array,
      length = long[long.length - 1]!;
    for (let ring = 0, vertex = 0; ring <= RINGS; ring += 1) {
      const along = long[ring * (SIDES + 1)]!;
      const end = AT_PLUG.shade * (1 - THREE.MathUtils.smoothstep(Math.min(along, length - along), 0, AT_PLUG.reach));
      const strength = pressed?.[ring * 4 + 3] ?? 0;
      // Nothing presses on most rings, which are the same all around.
      if (!strength) {
        into.fill(end * 255, vertex, (vertex += SIDES + 1));
        continue;
      }
      for (let side = 0; side <= SIDES; side += 1, vertex += 1) {
        const toward = Math.max(
          0,
          facing[vertex * 3]! * pressed![ring * 4]! +
            facing[vertex * 3 + 1]! * pressed![ring * 4 + 1]! +
            facing[vertex * 3 + 2]! * pressed![ring * 4 + 2]!,
        );
        into[vertex] = Math.min(1, end + strength * toward) * 255;
      }
    }
    shades.needsUpdate = true;
  };

  let radius = JACKET_RADIUS;
  const drawJacket = (points: readonly Point3[]) => {
    const laid = line.through(points);
    let sideX = 0,
      sideY = 0,
      sideZ = 0,
      vertex = 0,
      along = 0;
    for (let ring = 0; ring <= RINGS; ring += 1) {
      const x = laid[ring * 3]!,
        y = laid[ring * 3 + 1]!,
        z = laid[ring * 3 + 2]!,
        ahead = Math.min(RINGS, ring + 1) * 3,
        behind = Math.max(0, ring - 1) * 3;
      centers[ring]!.set(x, y, z);
      if (ring) along += centers[ring]!.distanceTo(centers[ring - 1]!);
      (alongs.array as Float32Array).fill(along, ring * (SIDES + 1), (ring + 1) * (SIDES + 1));
      let alongX = laid[ahead]! - laid[behind]!,
        alongY = laid[ahead + 1]! - laid[behind + 1]!,
        alongZ = laid[ahead + 2]! - laid[behind + 2]!;
      const way = Math.hypot(alongX, alongY, alongZ) || 1;
      alongX /= way;
      alongY /= way;
      alongZ /= way;
      if (ring === 0) {
        if (Math.abs(alongY) < 0.9) {
          sideX = -alongZ;
          sideY = 0;
          sideZ = alongX;
        } else {
          sideX = 0;
          sideY = alongZ;
          sideZ = -alongY;
        }
      } else {
        // Carried on from ring to ring, so that the jacket never twists.
        const turned = sideX * alongX + sideY * alongY + sideZ * alongZ;
        sideX -= alongX * turned;
        sideY -= alongY * turned;
        sideZ -= alongZ * turned;
      }
      const long = Math.hypot(sideX, sideY, sideZ) || 1;
      sideX /= long;
      sideY /= long;
      sideZ /= long;
      const upX = alongY * sideZ - alongZ * sideY,
        upY = alongZ * sideX - alongX * sideZ,
        upZ = alongX * sideY - alongY * sideX;
      for (let index = 0; index <= SIDES; index += 1, vertex += 3) {
        const cos = AROUND[index * 2]!,
          sin = AROUND[index * 2 + 1]!,
          outX = sideX * cos + upX * sin,
          outY = sideY * cos + upY * sin,
          outZ = sideZ * cos + upZ * sin;
        going[vertex] = alongX;
        going[vertex + 1] = alongY;
        going[vertex + 2] = alongZ;
        facing[vertex] = outX;
        facing[vertex + 1] = outY;
        facing[vertex + 2] = outZ;
        at[vertex] = x + outX * radius;
        at[vertex + 1] = y + outY * radius;
        at[vertex + 2] = z + outZ * radius;
      }
    }
    positions.needsUpdate = true;
    normals.needsUpdate = true;
    tangents.needsUpdate = true;
    alongs.needsUpdate = true;
    revision += 1;
    shade();
  };

  let level = 1,
    opacity = 1;
  const own = new THREE.Color(),
    worn: CablePaint = { color: new THREE.Color(), light: 1, emission: 0, ownLight: 0, sheath: 1, plug: 1 };
  let version = 0;
  const seeThrough = () => worn.sheath < 1 || worn.plug < 1;
  /** Outlines go over their shells; otherwise what is see-through waits until all else is there. */
  const order = () => {
    const at = rimMeshes.length ? DRAW_ORDER.outlined : seeThrough() ? DRAW_ORDER.seeThrough : DRAW_ORDER.cable;
    for (const mesh of solids) mesh.renderOrder = at;
  };
  let glowing = 0,
    outline: RimLook | null = null;
  /** Puts the shells of its edge around it, anew where its colour asks for another. */
  const edge = () => {
    for (const mesh of rimMeshes) mesh.removeFromParent();
    rimMeshes = outline
      ? solids.flatMap(source =>
          rims.materials(outline!, dark).map((material, layer) => {
            const mesh = new THREE.Mesh(source.geometry, material);
            mesh.frustumCulled = source.frustumCulled;
            mesh.renderOrder = DRAW_ORDER.rim + layer;
            source.parent!.add(mesh);
            return mesh;
          }),
        )
      : [];
    order();
    version += 1;
  };
  let dark = false;
  /** What stands in the light alone has shadows of its neighbours on it and nothing around that would brighten them. */
  const shine = () => {
    worn.emission = Math.max(glowing, worn.ownLight * FILL);
    finish.dye(worn);
    version += 1;
  };
  /** A plug throws less of a shadow on its panel the further it is out of its jack, or the less of it there is. */
  const seat = () => {
    for (const { shadow, look, seated } of plugs) {
      look.shadow = seated * worn.plug;
      contacts.setStrength(shadow, look.shadow);
    }
  };
  const paint = () => {
    const light = THREE.MathUtils.lerp(STEPPED_BACK.light, 1, level);
    worn.color.copy(own).multiplyScalar(light);
    worn.light = light;
    worn.sheath = THREE.MathUtils.lerp(STEPPED_BACK.sheath, 1, level) * opacity;
    worn.plug = THREE.MathUtils.lerp(STEPPED_BACK.plug, 1, level) * opacity;
    seat();
    // One that has faded away would still hide what is behind it.
    whole.visible = opacity > 0;
    // Its shadows would darken what is to be read through it.
    for (const mesh of solids) mesh.castShadow = level >= 0.5 && opacity >= 1;
    for (const mesh of silhouettes) mesh.visible = seeThrough();
    order();
    shine();
  };

  const look: CableLook = {
    object,
    jacket: geometry,
    plugs: plugs.map(slot => slot.look),
    paint: worn,
    get version() {
      return version;
    },
    get seeThrough() {
      return seeThrough();
    },
    get plugsAlike() {
      return opacity > 0 && !rimMeshes.length;
    },
    get jacketAlike() {
      return look.plugsAlike && span.material === jacket;
    },
    drawTogether(together, sheath) {
      const layer = (mesh: THREE.Object3D, away: boolean) => mesh.layers.set(away ? DRAWN_TOGETHER : 0);
      // A solid and the twin that lays its depth down go the same way: whoever draws the one draws the other.
      solids.forEach((mesh, index) => {
        const away = mesh === span ? sheath : together;
        layer(mesh, away);
        layer(silhouettes[index]!, away);
      });
      for (const { shadow } of plugs) layer(shadow, together);
    },
  };

  return {
    object,
    centers,
    look,
    get revision() {
      return revision;
    },
    get opacity() {
      return worn.sheath;
    },
    press: shade,
    plugMeshes: end =>
      [...Object.values(plugs[end === 'start' ? 0 : 1]!.kinds), ...plugs[end === 'start' ? 0 : 1]!.others.values()]
        .filter(({ visible }) => visible)
        .flatMap(({ children }) => children.filter((mesh): mesh is THREE.Mesh => solids.includes(mesh as THREE.Mesh))),
    pose(points, ends, lifts = [0, 0]) {
      ends.forEach(({ position, normal, exit: aside, onPlug, socket }, index) => {
        const slot = plugs[index]!,
          { plug, kinds, contact } = slot,
          kind = plugKind(socket),
          exit = kind ? undefined : aside,
          outward = unit(normal);
        plug.position.copy(position).addScaledVector(outward, lifts[index]! - PLUG_INSERTION);
        if (exit)
          plug.quaternion.setFromRotationMatrix(basis.makeBasis(exit, outward, spoke.crossVectors(exit, outward)));
        else plug.quaternion.setFromUnitVectors(axisY, outward);
        contact.visible = !kind && lifts[index]! > 0.01;
        // A clip holds on above the panel, so it lays no shadow ring around anything.
        slot.seated = onPlug || kind === 'clip' ? 0 : THREE.MathUtils.clamp(1 - lifts[index]! / 4, 0, 1);
        kinds.straight.visible = !exit && !kind;
        kinds.stackable.visible = !!exit;
        for (const group of slot.others.values()) group.visible = false;
        if (kind) otherOf(slot, kind).visible = true;
        plug.updateMatrix();
        slot.look.shadowPlace.multiplyMatrices(plug.matrix, slot.shadow.matrix);
        slot.look.stackable = !!exit;
        slot.look.kind = kind;
        slot.look.contact = contact.visible;
      });
      seat();
      version += 1;
      radius = jacketRadius(ends);
      drawJacket(points);
    },
    style(color) {
      own.set(color);
      paint();
      const was = dark;
      dark = toneOf(color) === 'dark';
      if (dark !== was && outline) edge();
    },
    emphasis(next) {
      level = next;
      paint();
    },
    inLight(kept) {
      worn.ownLight = kept ? 1 : 0;
      shine();
    },
    glow(strength) {
      glowing = strength;
      shine();
    },
    fade(next) {
      opacity = next;
      paint();
    },
    rim(look) {
      outline = look;
      edge();
    },
    dress(coat) {
      span.material = coat?.jacket ?? jacket;
      version += 1;
      if (!coat) {
        halo?.removeFromParent();
        return;
      }
      worn.ownLight = 1;
      finish.dye(worn);
      if (!halo) {
        halo = new THREE.Mesh(geometry, coat.halo);
        halo.frustumCulled = false;
        halo.renderOrder = DRAW_ORDER.rim;
      }
      halo.material = coat.halo;
      whole.add(halo);
    },
    dispose() {
      geometry.dispose();
      jacket.dispose();
      moulding.dispose();
      metal.dispose();
      object.clear();
    },
  };
}
