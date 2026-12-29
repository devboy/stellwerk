import * as THREE from 'three';
import type { Definition, Instance } from '../generated/contracts.ts';
import type { AnchorOutlines } from '../hardware/controlOutline.ts';
import { DRAW_ORDER } from './drawOrder.ts';
import type { FaceplateLibrary } from './faceplates.ts';
import { panelSize } from './faceplates.ts';
import { describePanelHardware, PANEL_SURFACE_Z, type HardwarePart, type PanelSite } from './hardwareParts.ts';
import type { PanelMarkingLibrary } from './panelMarkings.ts';
import type { SurfaceLibrary } from './surfaces.ts';
import { isReal } from '../model/placement.ts';

const BLANK_THICKNESS = 2.4;
export const MODULE_DEPTH_MM = 24;
const EDGE_GAP = 0.36;
const EDGE_BEVEL = 0.35;

/** An unplaced module the user has to hand, so it lies on the desk. */
export function isParked(instance: Instance, placed: boolean) {
  return !placed && isReal(instance);
}

export type ModuleObject = {
  group: THREE.Group;
  /** The bare panel in `group`. */
  blank: THREE.Mesh;
  parts: HardwarePart[];
  sites: PanelSite[];
  outlines: AnchorOutlines;
};

type PanelGeometry = { blank: THREE.BufferGeometry; face: THREE.BufferGeometry };

/** Geometry shared by every module of a size. */
export type ModuleGeometryLibrary = {
  panel(width: number, height: number): PanelGeometry;
  dispose(): void;
};

export function createModuleGeometryLibrary(): ModuleGeometryLibrary {
  const panels = new Map<string, PanelGeometry>();
  const createPanel = (width: number, height: number): PanelGeometry => {
    const inset = EDGE_GAP / 2 + EDGE_BEVEL;
    const outline = new THREE.Shape();
    outline.moveTo(inset, -inset);
    outline.lineTo(inset, -height + inset);
    outline.lineTo(width - inset, -height + inset);
    outline.lineTo(width - inset, -inset);
    outline.closePath();
    const blank = new THREE.ExtrudeGeometry(outline, {
      depth: BLANK_THICKNESS - EDGE_BEVEL * 2,
      bevelEnabled: true,
      bevelSize: EDGE_BEVEL,
      bevelThickness: EDGE_BEVEL,
      bevelSegments: 2,
    });
    blank.translate(0, 0, PANEL_SURFACE_Z - BLANK_THICKNESS + EDGE_BEVEL);
    // The print is trimmed at the bevel, never rescaled, so artwork stays registered to the hardware.
    const face = new THREE.PlaneGeometry(width - inset * 2, height - inset * 2).translate(width / 2, -height / 2, 0);
    const position = face.getAttribute('position'),
      uv = face.getAttribute('uv');
    for (let index = 0; index < position.count; index += 1)
      uv.setXY(index, position.getX(index) / width, 1 + position.getY(index) / height);
    return { blank, face };
  };
  return {
    panel(width, height) {
      const key = `${width}:${height}`;
      let geometry = panels.get(key);
      if (!geometry) {
        geometry = createPanel(width, height);
        panels.set(key, geometry);
      }
      return geometry;
    },
    dispose() {
      panels.forEach(({ blank, face }) => {
        blank.dispose();
        face.dispose();
      });
      panels.clear();
    },
  };
}

export type ModuleKit = {
  geometry: ModuleGeometryLibrary;
  surfaces: SurfaceLibrary;
  faceplates: FaceplateLibrary;
  markings: PanelMarkingLibrary;
};

/** Applies the print and lettering to a built module without touching its hardware. */
export function skinModule(kit: ModuleKit, group: THREE.Group, definition: Definition, faceplateOpacity: number) {
  const mesh = (name: string) => group.getObjectByName(name) as THREE.Mesh;
  const print = kit.faceplates.material(definition, faceplateOpacity);
  const layers = [
    // Under a fully opaque print the bare panel is hidden, and its cutouts should show metal.
    ['module-face', print && faceplateOpacity >= 1 ? null : kit.surfaces.get('schematicFace')],
    ['module-faceplate', print],
    ['module-markings', kit.markings.material(definition, print ? faceplateOpacity : 0)],
  ] as const;
  for (const [name, material] of layers) {
    const layer = mesh(name);
    layer.visible = material !== null;
    if (material) layer.material = material;
  }
}

/** The electronics behind the panel: seen through empty rack space, and what a parked module rests on. */
function circuitBoard(width: number, height: number): HardwarePart {
  const boardHeight = Math.min(106, height * 0.84);
  return {
    shape: 'box',
    finish: 'circuit',
    layer: 'board',
    position: [width / 2, -height / 2, -MODULE_DEPTH_MM],
    scale: [Math.max(width * 0.6, width - 5), boardHeight, MODULE_DEPTH_MM],
  };
}

/** Builds a module in panel space: origin at its top-left corner, artwork facing +Z. */
export function buildModuleObject(
  kit: ModuleKit,
  instance: Instance,
  definition: Definition,
  faceplateOpacity: number,
): ModuleObject {
  const { width, height } = panelSize(definition);
  const geometry = kit.geometry.panel(width, height);
  const group = new THREE.Group();
  group.name = `module:${instance.id}`;
  group.userData = { kind: 'module', instanceId: instance.id };

  const blank = new THREE.Mesh(geometry.blank, kit.surfaces.get('panelEdge'));
  blank.userData = group.userData;
  blank.renderOrder = DRAW_ORDER.blank;
  blank.castShadow = blank.receiveShadow = true;
  group.add(blank);
  ['module-face', 'module-faceplate', 'module-markings'].forEach((name, index) => {
    const layer = new THREE.Mesh(geometry.face);
    layer.name = name;
    layer.position.z = PANEL_SURFACE_Z + 0.06 * (index + 1);
    layer.receiveShadow = true;
    layer.renderOrder = DRAW_ORDER.panel + index;
    group.add(layer);
  });
  skinModule(kit, group, definition, faceplateOpacity);

  return { group, blank, ...hardwareOf(definition, instance) };
}

/** What stands on a module's panel, with its controls as they are noted. */
export function hardwareOf(definition: Definition, instance: Instance): Omit<ModuleObject, 'group' | 'blank'> {
  const { width, height } = panelSize(definition);
  const { sites, parts, outlines } = describePanelHardware(definition, instance);
  return { parts: [...parts, circuitBoard(width, height)], sites, outlines };
}
