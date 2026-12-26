import * as THREE from 'three';
import type { CableSide } from '../../model/cableInHand.ts';
import type { CableLayer } from '../cableLayer.ts';
import { seatKey, type CableSeats } from '../cableSeats.ts';
import type { CableStand } from '../cableStand.ts';
import { panelBox, pointBox } from '../highlights.ts';
import type { PickPanel } from '../picker.ts';

/** A point of the canvas in pixels, or null when it is out of view. */
export type CanvasPoint = [x: number, y: number] | null;

/** Where things are in the picture, for browser tests. Only a test build has it. */
export type RackFacts = {
  site(instanceId: string, siteId: string): CanvasPoint;
  module(instanceId: string): CanvasPoint;
  holder(color: string): CanvasPoint;
  plug(cableId: string, side: CableSide): CanvasPoint;
  cable(cableId: string): CanvasPoint;
};

type Inspected = {
  host: HTMLElement;
  camera: THREE.PerspectiveCamera;
  cables: CableLayer;
  stand: CableStand;
  panels(): ReadonlyMap<string, PickPanel>;
  seats(): CableSeats;
};

export function inspectRack({ host, camera, cables, stand, panels, seats }: Inspected): RackFacts {
  const view = () => ({ width: host.clientWidth, height: host.clientHeight });
  const at = (point: THREE.Vector3 | null | undefined): CanvasPoint => {
    const box = point && pointBox(point, camera, view(), 0);
    return box ? [box.left, box.top] : null;
  };
  return {
    site(instanceId, siteId) {
      const panel = panels().get(instanceId),
        site = panel?.sites.find(({ id }) => id === siteId);
      return panel && site
        ? at(
            new THREE.Vector3(site.x, site.y, site.kind === 'port' ? site.seat : site.base).applyMatrix4(
              panel.object.matrixWorld,
            ),
          )
        : null;
    },
    module(instanceId) {
      const panel = panels().get(instanceId),
        box = panel && panelBox(panel, camera, view());
      return box ? [(box.left + box.right) / 2, (box.top + box.bottom) / 2] : null;
    },
    holder: color => at(stand.plug(color)?.position.add(new THREE.Vector3(0, -45, 0))),
    plug(cableId, side) {
      const seat = seats().plugs.get(seatKey(cableId, side));
      return at(seat?.position.clone().addScaledVector(seat.normal, 7));
    },
    cable(cableId) {
      const line = cables.line(cableId);
      return at(line?.[line.length >> 1]);
    },
  };
}
