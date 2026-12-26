import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Definition, Gear, Thing } from '../../generated/contracts.ts';
import type { AnchorOutlines } from '../../hardware/controlOutline.ts';
import { gearFace, type GearSide } from '../../hardware/gearFace.ts';
import { DRAW_ORDER } from '../drawOrder.ts';
import { panelSize } from '../faceplates.ts';
import {
  describePanelHardware,
  keyTops,
  PANEL_SURFACE_Z,
  type HardwarePart,
  type PanelSite,
} from '../hardwareParts.ts';
import type { ModuleKit } from '../moduleObject.ts';
import { standard } from '../surfaceMaterial.ts';
import { bodyGeometry, feetGeometry, putSide, standOf } from './body.ts';

export type GearValues = Thing['values'];

/** One side of a device in panel space, as a module's is: what is printed on it, and the hardware for the batches. */
export type GearSideObject = {
  side: GearSide;
  definition: Definition;
  group: THREE.Group;
  parts: HardwarePart[];
  sites: PanelSite[];
  outlines: AnchorOutlines;
  dispose(): void;
};

export type GearObject = {
  /** Stands on the desk at y = 0, about the middle of its outline, its front to +Z. */
  object: THREE.Group;
  sides: GearSideObject[];
  dispose(): void;
};

/** Where the picture of the side shows what lies at this height above it. */
function printed(
  width: number,
  height: number,
  areas: { x: number; y: number; z: number; width: number; height: number }[],
) {
  const pieces = areas.map(area => {
    const piece = new THREE.PlaneGeometry(area.width, area.height).translate(area.x, area.y, area.z);
    const position = piece.getAttribute('position'),
      uv = piece.getAttribute('uv');
    for (let index = 0; index < position.count; index += 1)
      uv.setXY(index, position.getX(index) / width, 1 + position.getY(index) / height);
    return piece;
  });
  const merged = mergeGeometries(pieces);
  pieces.forEach(piece => piece.dispose());
  return merged;
}

/** Builds a side by itself, which is also how the back is folded up. */
export function buildGearSide(kit: ModuleKit, gear: Gear, side: GearSide, values: GearValues = {}): GearSideObject {
  const definition = gearFace(gear, side),
    { width, height } = panelSize(definition),
    { edgeMm: edge = 0 } = gear.body;
  const { parts, sites, outlines } = describePanelHardware(definition, { values });
  const geometry = printed(width, height, [
    {
      x: width / 2,
      y: -height / 2,
      z: PANEL_SURFACE_Z + 0.06,
      width: width - edge * 2,
      height: height - edge * 2,
    },
    // The lettering on keys lies in the same picture.
    ...keyTops(definition),
  ]);
  const face = new THREE.Mesh(geometry, kit.faceplates.material(definition, 1) ?? kit.surfaces.get('schematicFace'));
  face.name = 'gear-face';
  face.receiveShadow = true;
  face.renderOrder = DRAW_ORDER.panel;
  const group = new THREE.Group();
  group.name = `gear-${side}`;
  group.add(face);
  return { side, definition, group, parts, sites, outlines, dispose: () => geometry.dispose() };
}

/** Builds a device from its few figures and its two sides. */
export function buildGearObject(kit: ModuleKit, gear: Gear, values: GearValues = {}): GearObject {
  const { body } = gear,
    stand = standOf(body, gear.size.depthMm),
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
  const sides = (['top', 'back', ...(gear.front ? (['front'] as const) : [])] as const).map(side => {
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
      geometry.dispose();
      feet.dispose();
      paint.dispose();
    },
  };
}
