import * as THREE from 'three';
import { HP_MM, SPEAKERS, type Definition } from '../../generated/contracts.ts';
import { SPEAKER_JACKS } from '../../model/desk/cables.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { endpointKey } from '../cableSeats.ts';
import { createHardwareBatches, type HardwareBatches } from '../hardwareBatches.ts';
import { describePanelHardware } from '../hardwareParts.ts';
import { collectSiteAnchors } from '../moduleLayer.ts';
import type { PickPanel } from '../picker.ts';
import { SPEAKER, TWEETER_Y } from '../scenery/speakers.ts';
import { standard } from '../surfaceMaterial.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { HardwareLibraries } from './hardware.ts';

/** The input of a speaker, on its front beside the reflex port, as far from the light above it. */
export const SPEAKER_PLATE = { width: 30, height: 26, x: -SPEAKER.width / 2 + 26, y: 24 };

/** The jacks by which the speakers on the desk can be patched, one on each. */
export type SpeakerJacks = {
  object: THREE.Group;
  batches: HardwareBatches;
  arrange(layout: WorkspaceLayout): void;
  panels(): PickPanel[];
  collectAnchors(anchors: Map<string, CableAnchor>): void;
  dispose(): void;
};

export function createSpeakerJacks(libraries: HardwareLibraries): SpeakerJacks {
  const object = new THREE.Group();
  object.name = 'speaker-jacks';
  const batches = createHardwareBatches(libraries.shapes, libraries.surfaces);
  const plate = new THREE.BoxGeometry(SPEAKER_PLATE.width, SPEAKER_PLATE.height, 2),
    paint = standard({ color: 0x17181a, roughness: 0.4, metalness: 0.6 });
  object.add(batches.object);

  const jacks = SPEAKER_JACKS.map(port => {
    const placed = { ...port, xMm: SPEAKER_PLATE.width / 2, yMm: SPEAKER_PLATE.height / 2 };
    const definition: Definition = {
      id: `speaker.${port.id}`,
      manufacturer: '',
      model: 'Speaker',
      variant: '',
      hp: SPEAKER_PLATE.width / HP_MM,
      panelHeightMm: SPEAKER_PLATE.height,
      ports: [placed],
      controls: [],
      screens: [],
      screwHeads: [],
      sockets: [],
      screws: [],
      sources: [],
    };
    const { parts, sites, outlines } = describePanelHardware(definition, { values: {} });
    const group = new THREE.Group(),
      face = new THREE.Mesh(plate, paint);
    face.position.set(SPEAKER_PLATE.width / 2, -SPEAKER_PLATE.height / 2, -1);
    group.add(face);
    object.add(group);
    batches.set(port.id, group, parts);
    return { port: placed, group, sites, outlines };
  });

  return {
    object,
    batches,
    arrange({ speakers }) {
      jacks.forEach(({ group }, index) => {
        const { x, z, yaw, tweeterY } = speakers[index]!;
        group.position
          .set(SPEAKER_PLATE.x - SPEAKER_PLATE.width / 2, tweeterY - TWEETER_Y + SPEAKER_PLATE.y + SPEAKER_PLATE.height / 2, SPEAKER.depth / 2 + 2)
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
          .add(new THREE.Vector3(x, 0, z));
        group.rotation.y = yaw;
        group.updateMatrixWorld(true);
      });
    },
    panels: () =>
      jacks.map(({ group, sites, outlines }) => ({
        instanceId: SPEAKERS,
        object: group,
        width: SPEAKER_PLATE.width,
        height: SPEAKER_PLATE.height,
        sites,
        outlines,
        movable: false,
      })),
    collectAnchors(anchors) {
      for (const { port, group, sites } of jacks) {
        collectSiteAnchors(anchors, SPEAKERS, group, sites);
        const anchor = anchors.get(endpointKey({ instanceId: SPEAKERS, portId: port.id }));
        if (anchor) anchor.socket = port.socket;
      }
    },
    dispose() {
      batches.dispose();
      plate.dispose();
      paint.dispose();
    },
  };
}
