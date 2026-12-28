import type { Lead } from '../../model/leads.ts';
import * as THREE from 'three';
import type { CableSide } from '../../model/cableInHand.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { seatKey, type CableSeats } from '../cableSeats.ts';
import type { HeldCable } from '../heldCable.ts';
import type { CableStand } from '../cableStand.ts';
import { panelBox, pointBox } from '../highlights.ts';
import type { PickPanel } from '../picker.ts';

/** A point of the canvas in pixels, or null when it is out of view. */
export type CanvasPoint = [x: number, y: number] | null;

export type WorldPoint = [x: number, y: number, z: number];

/** Where things are in the picture, for browser tests. Only a test build has it. */
export type RackFacts = {
  site(instanceId: string, siteId: string): CanvasPoint;
  module(instanceId: string): CanvasPoint;
  holder(color: string, lead?: Lead): CanvasPoint;
  /** Where the bare end of the holder's comb is seen, beside its cables: `'start'` or `'end'` of it. */
  steel(end: string): CanvasPoint;
  plug(cableId: string, side: CableSide): CanvasPoint;
  cable(cableId: string): CanvasPoint;
  /** Every jack as it is now, by the key of its end: what cables are placed by. */
  jacks(): { key: string; at: CanvasPoint; world: WorldPoint }[];
  /** No device's back is coming up or going down, though the picture may still move elsewhere. */
  backsStill(): boolean;
  /** Both ends of every cable line that is drawn; the one in the hand has no id. */
  /** Every cable that is drawn: where its ends are, and the point halfway along. */
  lines(): { id: string | null; ends: [WorldPoint, WorldPoint]; middle: WorldPoint }[];
  /** How many times a cable has been worked out so far. */
  hung(): number;
};

type Inspected = {
  host: HTMLElement;
  camera: THREE.PerspectiveCamera;
  cables: CableLayer;
  stand: CableStand;
  panels(): ReadonlyMap<string, PickPanel>;
  seats(): CableSeats;
  anchors: ReadonlyMap<string, CableAnchor>;
  held: HeldCable;
  overlay: { backsStill(): boolean };
};

export function inspectRack(scene: Inspected): RackFacts {
  const { host, camera, cables, stand, panels, seats, anchors, held, overlay } = scene;
  const view = () => ({ width: host.clientWidth, height: host.clientHeight });
  const at = (point: THREE.Vector3 | null | undefined): CanvasPoint => {
    const box = point && pointBox(point, camera, view(), 0);
    return box ? [box.left, box.top] : null;
  };
  const world = ({ x, y, z }: { x: number; y: number; z: number }): WorldPoint => [x, y, z];
  return {
    jacks: () => [...anchors].map(([key, { position }]) => ({ key, at: at(position), world: world(position) })),
    backsStill: () => overlay.backsStill(),
    hung: () => cables.stats().hung,
    lines() {
      const drawn = [
        ...[...cables.pickable()].map(({ id, centers }) => ({ id: id as string | null, line: centers })),
        { id: null, line: held.seen().line },
      ];
      return drawn.flatMap(({ id, line }) =>
        line.length
          ? [
              {
                id,
                ends: [world(line[0]!), world(line.at(-1)!)] as [WorldPoint, WorldPoint],
                middle: world(line[line.length >> 1]!),
              },
            ]
          : [],
      );
    },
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
    holder: (color, lead = 'patch') => at(stand.plug(color, lead)?.position.add(new THREE.Vector3(0, -45, 0))),
    steel(end) {
      const { min, max } = stand.frame(),
        point = new THREE.Vector3(end === 'start' ? min.x - 4 : max.x + 4, max.y, (min.z + max.z) / 2);
      return at(point.applyMatrix4(stand.object.parent!.matrixWorld));
    },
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
