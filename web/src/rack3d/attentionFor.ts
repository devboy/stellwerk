import * as THREE from 'three';
import { LIT } from '../design/scene.ts';
import type { StageSituation } from '../views/stageLight.ts';
import type { LitPlace, LitScene } from './attention.ts';
import type { PickPanel } from './picker.ts';

/** From the panel to the top of its knobs. The case behind and in front of it stays as it is. */
const DEPTH = { behind: 1, before: 30 };
const AROUND_CASE_MM = 20,
  CLOSE_UP_SOFT_MM = 40,
  /** The case stands in a pool of light: over the desk around it the light runs out without an edge. */
  POOL_MM = 260;

export const panelPlace = ({ instanceId, object, width, height }: PickPanel, light: number): LitPlace => ({
  key: instanceId,
  object,
  light,
  module: true,
  center: new THREE.Vector3(width / 2, -height / 2, (DEPTH.before - DEPTH.behind) / 2),
  half: new THREE.Vector3(width / 2, height / 2, (DEPTH.before + DEPTH.behind) / 2),
});

const boxPlace = (
  key: string,
  { object, bounds }: Lightable,
  light: number,
  beyond: number,
  soft?: number,
): LitPlace => ({
  key,
  object,
  light,
  soft,
  center: bounds.getCenter(new THREE.Vector3()),
  half: bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(beyond),
});

type Lightable = { object: THREE.Object3D; bounds: THREE.Box3 };
type Places = {
  /** The case and everything mounted in it, if a rack is at hand. */
  rack: Lightable | null;
  /** Where a module in focus stands in front of the rack, with its neighbours and the cables between them. */
  closeUp?: Lightable | null;
  panelOf(instanceId: string): PickPanel | undefined;
};

/** Turns what should be lit into places in the scene. */
export function attentionFor(
  { dusk, ids, light, chosen }: StageSituation,
  { rack, closeUp, panelOf }: Places,
): LitScene {
  const wide = [
    ...(rack ? [boxPlace('rack', rack, dusk.rack, AROUND_CASE_MM, POOL_MM)] : []),
    ...(closeUp ? [boxPlace('close-up', closeUp, LIT.cables, 0, CLOSE_UP_SOFT_MM)] : []),
  ];
  return {
    room: dusk.room,
    places: [
      ...wide,
      ...ids.flatMap(id => {
        const panel = panelOf(id);
        return panel ? [panelPlace(panel, id === chosen ? LIT.chosen : light)] : [];
      }),
    ],
  };
}
