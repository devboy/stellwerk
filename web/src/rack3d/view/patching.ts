import * as THREE from 'three';
import type { Endpoint, Project } from '../../generated/contracts.ts';
import { invites, type CableInHand, type CableSide } from '../../model/cableInHand.ts';
import { equalEndpoints } from '../../model/projectIndex.ts';
import type { PlugTarget } from '../../model/patchTarget.ts';
import { cableFloors } from '../deskGear.ts';
import { plugTail } from '../cableBody.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { endpointKey, seatCables, seatKey, type CableSeats } from '../cableSeats.ts';
import type { CableStand } from '../cableStand.ts';
import { handPose } from '../handPose.ts';
import type { HeldCable } from '../heldCable.ts';
import type { LitJack } from '../jackLights.ts';
import { barSolid, type Obstacle } from '../obstacles.ts';
import { partSolids } from '../partObstacles.ts';
import type { Picker } from '../picker.ts';
import { handOf } from '../pointerInput.ts';
import type { createStackCounts } from '../stackCounts.ts';
import type { RackModel } from './rackModel.ts';
import type { Surroundings } from './surroundings.ts';
import type { Scene3DProps } from './updates.ts';

export type PatchingParts = {
  cables: CableLayer;
  held: HeldCable;
  counts: ReturnType<typeof createStackCounts>;
  stand: CableStand;
  picker: Picker;
  model: RackModel;
  surroundings: Surroundings;
  props(): Scene3DProps;
  /** Modules that are on their way, whose cables hang loosely. */
  moving(): ReadonlySet<string>;
};

/** The cables: seated on the jacks wherever those are now, in the hand, or about to be plugged in. */
export type Patching = {
  /** Where every jack is now. */
  anchors: ReadonlyMap<string, CableAnchor>;
  seats(): CableSeats;
  /** Seats and hangs all cables. `atHome` says that no special view has modules elsewhere. World matrices must be current. */
  hang(atHome: boolean): void;
  /** The plug that lies on top in a jack, if any. */
  plugOnTop(jack: Endpoint): PlugTarget | null;
  /** The jacks that light up for the cable in hand, within these modules if given. */
  invitingJacks(hand: CableInHand, within: ReadonlySet<string> | null): readonly LitJack[];
  /** Moves the cable in hand to where the ray points, onto a jack if given. */
  aimHand(ray: THREE.Ray, jack: Endpoint | null, cameraMoves: boolean): void;
  /** The cable in hand goes into this jack. */
  plugIn(jack: Endpoint): void;
};

export function createPatching({
  cables,
  held,
  counts,
  stand,
  picker,
  model,
  surroundings,
  props,
  moving,
}: PatchingParts): Patching {
  const anchors = new Map<string, CableAnchor>();
  /** Where the jacks are when every module is where it belongs. Cables hang from there, whatever is shown. */
  let homeAnchors: ReadonlyMap<string, CableAnchor> = new Map();
  let seats: CableSeats = seatCables([], anchors);
  /** Pointing somewhere else changes none of the inviting jacks, so they are kept. */
  let invited: { hand: CableInHand; project: Project; seats: CableSeats; among: string; jacks: LitJack[] } | null =
    null;

  /** The cable in hand is seen up close, so it also rests on knobs and on the plugs of all others. */
  const handObstacles = (): Obstacle[] => {
    const { cableInHand } = props(),
      own = cableInHand?.kind === 'replug' ? cableInHand.cableId : 'new';
    return [
      ...surroundings.obstacles,
      partSolids(model.panels.values()),
      ...[...seats.plugs]
        .filter(([key]) => !key.startsWith(own))
        .map(([, seat]) => barSolid(seat.position, plugTail(seat).position, 4)),
    ];
  };

  return {
    anchors,
    seats: () => seats,
    hang(atHome) {
      const { project, presentation, cableInHand, resizingCase, animations } = props(),
        { connections } = project.patch;
      anchors.clear();
      model.modules.collectAnchors(anchors);
      model.external.collectAnchors(anchors);
      seats = seatCables(connections, anchors, held.shows(cableInHand) ? cableInHand : null);
      const handed = held.sync({
        project,
        hand: cableInHand,
        seats,
        obstacles: cableInHand ? handObstacles() : [],
        line: cables.line,
        animated: animations,
        holderPlug: stand.plug,
      });
      if (handed) seats = seatCables(connections, anchors);
      counts.sync(seats);
      counts.object.visible = presentation.cables === 'all';
      const inHand = held.shows(cableInHand) && cableInHand?.kind === 'replug' ? cableInHand.cableId : null;
      if (atHome) homeAnchors = new Map(anchors);
      const unsettled = atHome ? moving() : null,
        loose = new Set(
          unsettled?.size
            ? connections
                .filter(({ from, to }) => unsettled.has(from.instanceId) || unsettled.has(to.instanceId))
                .map(({ id }) => id)
            : [],
        );
      cables.sync({
        connections,
        seats: atHome ? seats : seatCables(connections, homeAnchors, held.shows(cableInHand) ? cableInHand : null),
        obstacles:
          atHome && handOf(props()) !== 'modules' && !resizingCase
            ? surroundings.restingObstacles()
            : surroundings.hungOver,
        floors: cableFloors(surroundings.layout, model.footprint().beside.gear.values()),
        inHand,
        handed,
        loose: { ids: loose, obstacles: surroundings.obstacles, swings: animations },
      });
    },
    plugOnTop(jack) {
      const top = seats.tops.get(endpointKey(jack));
      for (const { id, from, to } of top ? props().project.patch.connections : [])
        for (const [side, endpoint] of [
          ['from', from],
          ['to', to],
        ] as [CableSide, Endpoint][]) {
          if (seatKey(id, side) === top && equalEndpoints(endpoint, jack))
            return { on: 'plug', cableId: id, side, endpoint };
        }
      return null;
    },
    invitingJacks(hand, within) {
      const { project } = props(),
        among = within ? [...within].join() : '';
      if (invited?.hand === hand && invited.project === project && invited.seats === seats && invited.among === among)
        return invited.jacks;
      // Each ring lies on its own jack, also where plugs stand on it: it is what the pointer has to meet.
      const jacks = [...model.panels.values()]
        .filter(({ instanceId }) => !within || within.has(instanceId))
        .flatMap(({ instanceId, object, sites }) => {
          const scale = object.matrixWorld.getMaxScaleOnAxis(),
            normal = new THREE.Vector3(0, 0, 1).transformDirection(object.matrixWorld);
          return sites.flatMap(site =>
            site.kind === 'port' && invites(project, hand, { instanceId, portId: site.id })
              ? [
                  {
                    seat: {
                      position: new THREE.Vector3(site.x, site.y, site.seat).applyMatrix4(object.matrixWorld),
                      normal,
                    },
                    scale,
                  },
                ]
              : [],
          );
        });
      invited = { hand, project, seats, among, jacks };
      return jacks;
    },
    aimHand(ray, jack, cameraMoves) {
      const reference = held.reference(),
        key = jack && endpointKey(jack),
        anchor = key ? seats.next.get(key) : undefined;
      if (reference)
        held.aim(
          handPose(ray, picker, reference, anchor ? { anchor, taken: (seats.counts.get(key!) ?? 0) > 0 } : null),
          cameraMoves,
        );
    },
    plugIn(jack) {
      const seat = seats.next.get(endpointKey(jack));
      if (seat) held.pushIn(jack, seat);
    },
  };
}
