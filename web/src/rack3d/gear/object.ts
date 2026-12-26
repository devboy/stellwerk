import * as THREE from 'three';
import type { Definition, Gear, Thing } from '../../generated/contracts.ts';
import type { AnchorOutlines } from '../../hardware/controlOutline.ts';
import { caseSides, gearFace, type GearSide } from '../../hardware/gearFace.ts';
import { DRAW_ORDER } from '../drawOrder.ts';
import { panelSize } from '../faceplates.ts';
import {
  capTop,
  describePanelHardware,
  PANEL_SURFACE_Z,
  type Bulk,
  type HardwarePart,
  type PanelSite,
} from '../hardwareParts.ts';
import type { ModuleKit } from '../moduleObject.ts';
import { standard } from '../surfaceMaterial.ts';
import {
  bodyGeometry,
  feetGeometry,
  fieldOf,
  geometryOf,
  hollowsOf,
  putSide,
  shadeGeometry,
  shellBlocks,
  sideCovers,
  sideOutline,
  standOf,
} from './body.ts';
import { filled, holds, patch, triangle, type Patch } from './field.ts';

export type GearValues = Thing['values'];

/** One side of a device in panel space, as a module's is: what is printed on it, and the hardware for the batches. */
export type GearSideObject = {
  side: GearSide;
  definition: Definition;
  group: THREE.Group;
  parts: HardwarePart[];
  sites: PanelSite[];
  outlines: AnchorOutlines;
  bulks: Bulk[];
  covers(x: number, y: number): boolean;
  /** Puts the lettering where these settings lean its keys, and gives the hardware as they turn it. */
  pose(values: NonNullable<GearValues>): HardwarePart[];
  dispose(): void;
};

export type GearObject = {
  /** Stands on the desk at y = 0, about the middle of its outline, its front to +Z. */
  object: THREE.Group;
  sides: GearSideObject[];
  dispose(): void;
};

/** Shade that is painted: black, as dark as each point says. */
const SHADE = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });

/** Gives every point the place in the picture of the side that lies straight below it. */
function printed(geometry: THREE.BufferGeometry, width: number, height: number) {
  const position = geometry.getAttribute('position'),
    uv = new Float32Array(position.count * 2);
  for (let index = 0; index < position.count; index += 1)
    uv.set([position.getX(index) / width, 1 + position.getY(index) / height], index * 2);
  return geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Adds a level field by its four corners, counterclockwise. */
function level(into: Patch, corners: ReturnType<typeof capTop>) {
  const [a, b, c, d] = corners.map(at => new THREE.Vector3(...at)) as [
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
    ],
    normal = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
  triangle(into, [a, b, c], [normal, normal, normal]);
  triangle(into, [a, c, d], [normal, normal, normal]);
}

type Printed = { outline: THREE.Vector2[]; holes?: THREE.Vector2[][]; depth: number };

/** The flat pieces of a side that carry print, in its panel space, and how deep below it each lies. */
function printedPieces(gear: Gear, side: GearSide, width: number, height: number): Printed[] {
  const { body } = gear,
    { edgeMm: edge = 0 } = body;
  // The raised back is a plate of its own.
  if (side === 'raised')
    return [
      {
        outline: [
          new THREE.Vector2(edge, edge - height),
          new THREE.Vector2(width - edge, edge - height),
          new THREE.Vector2(width - edge, -edge),
          new THREE.Vector2(edge, -edge),
        ],
        depth: 0,
      },
    ];
  const stand = standOf(gear),
    floors = hollowsOf(body)
      .filter(recess => recess.side === side)
      .map(recess => ({ outline: fieldOf(recess, body, stand), depth: recess.depthMm })),
    holes = floors.map(({ outline }) => outline);
  return [
    ...shellBlocks(body, stand).flatMap(block => {
      const depth = block.depths[side];
      return depth === undefined ? [] : [{ outline: sideOutline(side, block, body, stand, edge), holes, depth }];
    }),
    ...floors,
  ];
}

/** How deep the ground lies at each place of a side. */
function groundOf(gear: Gear, side: GearSide) {
  const { body } = gear,
    stand = standOf(gear),
    fields = (body.recesses ?? [])
      .filter(recess => recess.side === side)
      .map(recess => ({ outline: fieldOf(recess, body, stand), depth: recess.depthMm }));
  if (!fields.length) return undefined;
  return (x: number, y: number) => fields.find(({ outline }) => holds(outline, x, y))?.depth ?? 0;
}

/** Builds a side by itself, which is also how the back is folded up. */
export function buildGearSide(
  kit: ModuleKit,
  gear: Gear,
  side: GearSide,
  values: NonNullable<GearValues> = {},
): GearSideObject {
  const definition = gearFace(gear, side),
    { width, height } = panelSize(definition),
    ground = groundOf(gear, side),
    built = describePanelHardware(definition, { values }, ground),
    pieces = printedPieces(gear, side, width, height),
    at = PANEL_SURFACE_Z + 0.06;
  /** What is printed on the side, and on the caps that stand on it, for all of it lies in one picture. */
  const print = (caps: readonly HardwarePart[]) => {
    const surface = patch();
    for (const { outline, holes, depth } of pieces) filled(surface, outline, at - depth, holes);
    for (const cap of caps) level(surface, capTop(cap));
    return printed(geometryOf(surface), width, height);
  };
  const face = new THREE.Mesh(
    print(built.caps),
    kit.faceplates.material(definition, 1) ?? kit.surfaces.get('schematicFace'),
  );
  face.name = 'gear-face';
  face.receiveShadow = true;
  face.renderOrder = DRAW_ORDER.panel;
  const group = new THREE.Group();
  group.name = `gear-${side}`;
  group.add(face);
  const leaning = (caps: readonly HardwarePart[]) => caps.map(({ tilt = 0 }) => tilt).join();
  let leans = leaning(built.caps);
  return {
    side,
    definition,
    group,
    parts: built.parts,
    sites: built.sites,
    outlines: built.outlines,
    bulks: built.bulks,
    covers: side === 'raised' ? () => true : sideCovers(side, gear.body, standOf(gear)),
    pose(next) {
      const { parts, caps } = describePanelHardware(definition, { values: next }, ground);
      if (leaning(caps) !== leans) {
        leans = leaning(caps);
        face.geometry.dispose();
        face.geometry = print(caps);
      }
      return parts;
    },
    dispose: () => face.geometry.dispose(),
  };
}

/** Builds a device from its few figures and its sides. */
export function buildGearObject(kit: ModuleKit, gear: Gear, values: GearValues = {}): GearObject {
  const { body } = gear,
    stand = standOf(gear),
    metal = body.finish === 'metal';
  const object = new THREE.Group();
  object.name = `gear:${gear.id}`;
  const paint = standard({ color: body.color, roughness: metal ? 0.36 : 0.55, metalness: metal ? 1 : 0 }),
    shell = new THREE.Mesh(bodyGeometry(body, stand), paint);
  shell.name = 'gear-body';
  shell.renderOrder = DRAW_ORDER.blank;
  shell.castShadow = shell.receiveShadow = true;
  const { geometry, at } = feetGeometry(body, stand),
    feet = new THREE.InstancedMesh(geometry, kit.surfaces.get('rubber'), at.length);
  at.forEach((matrix, index) => feet.setMatrixAt(index, matrix));
  feet.castShadow = feet.receiveShadow = true;
  object.add(shell, feet);
  const shade = shadeGeometry(body, stand),
    shades = shade && new THREE.Mesh(shade, SHADE);
  if (shades) {
    shades.name = 'gear-shade';
    shades.renderOrder = DRAW_ORDER.blank;
    object.add(shades);
  }
  const sides = caseSides(gear).map(side => {
    const built = buildGearSide(kit, gear, side, values);
    putSide(built.group, side, body, stand);
    object.add(built.group);
    return built;
  });
  return {
    object,
    sides,
    dispose() {
      for (const side of sides) side.dispose();
      shell.geometry.dispose();
      shades?.geometry.dispose();
      geometry.dispose();
      feet.dispose();
      paint.dispose();
    },
  };
}
