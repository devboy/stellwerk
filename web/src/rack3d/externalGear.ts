import * as THREE from 'three';
import { litAsOne } from './attention.ts';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Definition, Instance, Project } from '../generated/contracts.ts';
import type { AnchorOutlines } from '../hardware/controlOutline.ts';
import { indexProject } from '../model/projectIndex.ts';
import type { CableAnchor } from './cableRoute.ts';
import { panelSize } from './faceplates.ts';
import type { HardwareBatches } from './hardwareBatches.ts';
import { describePanelHardware, PANEL_FRONT_Z, type PanelSite } from './hardwareParts.ts';
import { collectSiteAnchors } from './moduleLayer.ts';
import type { PickPanel } from './picker.ts';
import type { WorkspaceLayout } from './workspaceLayout.ts';
import { jackName } from '../model/jackName.ts';
import { standard } from './surfaceMaterial.ts';

export const EXTERNAL_BOX = { height: 42, rim: 7 };

/** Gear outside the rack that cables lead to, drawn as small desktop boxes with their jacks on top. */
export type ExternalGear = {
  object: THREE.Group;
  sync(project: Project, layout: WorkspaceLayout): void;
  /** Moves boxes to other desk slots, for example while a drag makes room for a module. */
  arrange(slots: ReadonlyMap<string, { x: number; z: number }>): void;
  panels(): PickPanel[];
  collectAnchors(anchors: Map<string, CableAnchor>): void;
  dispose(): void;
};

function drawLegend(definition: Definition): THREE.CanvasTexture {
  const { width, height } = panelSize(definition);
  const scale = 16;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (context) {
    context.scale(scale, scale);
    context.fillStyle = '#23272a';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#ece8dd';
    context.strokeStyle = '#ece8dd';
    context.textAlign = 'center';
    context.font = '600 3.1px "Helvetica Neue", Arial, sans-serif';
    const words = definition.model
      .replace(/^External\s+/i, '')
      .toUpperCase()
      .split(' ');
    words.forEach((word, index) => context.fillText(word, width / 2, 16 + index * 4.4));
    context.lineWidth = 0.3;
    context.beginPath();
    context.moveTo(6, 27);
    context.lineTo(width - 6, 27);
    context.stroke();
    context.font = '600 2.7px "Helvetica Neue", Arial, sans-serif';
    for (const port of definition.ports)
      context.fillText(jackName(definition, port.id).split(' ').at(-1)!.toUpperCase(), port.xMm, port.yMm - 7);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function buildBox(definition: Definition) {
  const { width, height } = panelSize(definition);
  const { rim } = EXTERNAL_BOX;
  const bodyHeight = EXTERNAL_BOX.height - 5;
  const object = new THREE.Group();
  const enclosure = standard({ color: 0x2c3033, roughness: 0.5, metalness: 0.25 });
  const rubber = standard({ color: 0x0c0d0e, roughness: 0.85 });
  const legend = litAsOne(standard({ map: drawLegend(definition), roughness: 0.5 }));
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    object.add(mesh);
  };
  // The jack plate is panel space; the enclosure hangs below it.
  add(
    new RoundedBoxGeometry(width + rim * 2, height + rim * 2, bodyHeight, 4, 5),
    enclosure,
    width / 2,
    -height / 2,
    PANEL_FRONT_Z - bodyHeight / 2 - 0.2,
  );
  add(new THREE.PlaneGeometry(width, height), legend, width / 2, -height / 2, PANEL_FRONT_Z - 0.1);
  for (const x of [4, width - 4])
    for (const y of [-4, -height + 4]) {
      add(
        new THREE.CylinderGeometry(6, 5, 6, 18).rotateX(Math.PI / 2),
        rubber,
        x,
        y,
        PANEL_FRONT_Z - EXTERNAL_BOX.height + 3,
      );
    }
  return {
    object,
    dispose() {
      legend.map?.dispose();
      for (const material of [enclosure, rubber, legend]) material.dispose();
      object.traverse(child => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
    },
  };
}

export function createExternalGear(batches: HardwareBatches): ExternalGear {
  const object = new THREE.Group();
  object.name = 'external-gear';
  type Box = {
    instance: Instance;
    definition: Definition;
    key: string;
    group: THREE.Group;
    sites: PanelSite[];
    outlines: AnchorOutlines;
    dispose(): void;
  };
  const boxes = new Map<string, Box>();
  const remove = (id: string) => {
    const box = boxes.get(id);
    if (!box) return;
    object.remove(box.group);
    box.dispose();
    batches.delete(id);
    boxes.delete(id);
  };
  let deskY = 0;
  const put = ({ group }: Box, slot: { x: number; z: number }) => {
    group.rotation.x = -Math.PI / 2;
    group.position.set(
      slot.x + EXTERNAL_BOX.rim,
      deskY + EXTERNAL_BOX.height - PANEL_FRONT_Z,
      slot.z + EXTERNAL_BOX.rim,
    );
  };
  return {
    object,
    arrange(slots) {
      for (const [id, box] of boxes) {
        const slot = slots.get(id);
        if (slot) put(box, slot);
      }
    },
    sync(project, layout) {
      deskY = layout.desk.topY;
      const { drawn } = indexProject(project);
      const wanted = new Set<string>();
      for (const instance of project.instances) {
        const definition = instance.status === 'external' ? drawn(instance) : undefined;
        const slot = layout.gear.get(instance.id);
        if (!definition || !slot) continue;
        wanted.add(instance.id);
        const key = JSON.stringify([definition.model, definition.hp, definition.panelHeightMm, definition.ports]);
        if (boxes.get(instance.id)?.key !== key) {
          remove(instance.id);
          const { object: group, dispose } = buildBox(definition);
          group.name = `external:${instance.id}`;
          const { sites, parts, outlines } = describePanelHardware(definition, instance);
          boxes.set(instance.id, { instance, definition, key, group, sites, outlines, dispose });
          batches.set(instance.id, group, parts);
          object.add(group);
        }
        put(boxes.get(instance.id)!, slot);
      }
      for (const id of [...boxes.keys()]) if (!wanted.has(id)) remove(id);
    },
    panels: () =>
      [...boxes.values()].map(({ instance, definition, group, sites, outlines }) => ({
        instanceId: instance.id,
        object: group,
        ...panelSize(definition),
        sites,
        outlines,
        movable: false,
      })),
    collectAnchors(anchors) {
      for (const { instance, group, sites } of boxes.values()) collectSiteAnchors(anchors, instance.id, group, sites);
    },
    dispose() {
      for (const id of [...boxes.keys()]) remove(id);
    },
  };
}
