import * as THREE from 'three';
import { HP_MM, SPEAKERS, type Definition } from '../../generated/contracts.ts';
import { SPEAKER_JACKS } from '../../model/desk/cables.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { endpointKey } from '../cableSeats.ts';
import { createHardwareBatches, type HardwareBatches } from '../hardwareBatches.ts';
import { describePanelHardware } from '../hardwareParts.ts';
import { collectSiteAnchors } from '../moduleLayer.ts';
import type { PickPanel } from '../picker.ts';
import { SPEAKER, speakerFront, TWEETER_Y } from '../scenery/speakers.ts';
import { standard } from '../surfaceMaterial.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { HardwareLibraries } from './hardware.ts';

/** The input of a speaker, on its front beside the reflex port, as far from the light above it. */
export const SPEAKER_PLATE = { width: 30, height: 26, x: -SPEAKER.width / 2 + 34, y: 40 };

const UP = new THREE.Vector3(0, 1, 0);

/** The jacks by which the speakers on the desk can be patched, one on each. */
export type SpeakerJacks = {
  object: THREE.Group;
  batches: HardwareBatches;
  arrange(layout: WorkspaceLayout): void;
  /** Takes the jacks of speakers that are out of the picture along. Returns whether that changed any. */
  hide(gone: readonly boolean[]): boolean;
  /** While they are not shown they have no jacks either. */
  show(shown: boolean): void;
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
    show(shown) {
      object.visible = shown;
    },
    arrange({ speakers }) {
      // The plate lies on the curved front, turned as that is where it sits.
      const front = speakerFront(SPEAKER_PLATE.x);
      jacks.forEach(({ group }, index) => {
        const { x, z, yaw, tweeterY } = speakers[index]!;
        const turn = yaw + front.turn;
        group.position
          .set(SPEAKER_PLATE.x, tweeterY - TWEETER_Y + SPEAKER_PLATE.y, front.z + 2)
          .applyAxisAngle(UP, yaw)
          .add(new THREE.Vector3(x, 0, z))
          // Its own origin is the top left corner.
          .add(new THREE.Vector3(-SPEAKER_PLATE.width / 2, SPEAKER_PLATE.height / 2, 0).applyAxisAngle(UP, turn));
        group.rotation.y = turn;
        group.updateMatrixWorld(true);
      });
    },
    hide(gone) {
      let changed = false;
      jacks.forEach(({ group }, index) => {
        const visible = !gone[index];
        changed ||= group.visible !== visible;
        group.visible = visible;
      });
      if (changed) batches.sync();
      return changed;
    },
    panels: () =>
      (object.visible ? jacks : []).map(({ group, sites, outlines }) => ({
        instanceId: SPEAKERS,
        object: group,
        width: SPEAKER_PLATE.width,
        height: SPEAKER_PLATE.height,
        sites,
        outlines,
        movable: false,
      })),
    collectAnchors(anchors) {
      for (const { port, group, sites } of object.visible ? jacks : []) {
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
