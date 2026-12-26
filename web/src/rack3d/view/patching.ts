import * as THREE from 'three';
import { SPEAKERS, type Connection, type Endpoint, type Project } from '../../generated/contracts.ts';
import { invites, type CableInHand, type CableSide } from '../../model/cableInHand.ts';
import { equalEndpoints } from '../../model/projectIndex.ts';
import type { PlugTarget } from '../../model/patchTarget.ts';
import { cableFloors } from '../deskGear.ts';
import type { DeskScene } from '../../views/desk.ts';
import { scoped, unscoped } from '../../model/desk/ends.ts';
import { deskConnections, LOOSE } from './deskEnds.ts';
import type { DeskThings } from './deskThings.ts';
import type { SpeakerJacks } from './speakerJacks.ts';
import { plugTail } from '../cableBody.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { endpointKey, seatCables, seatKey, type CableSeats } from '../cableSeats.ts';
import type { CableStand } from '../cableStand.ts';
import { handPose } from '../handPose.ts';
import type { HeldCable } from '../heldCable.ts';
import type { LitJack } from '../jackLights.ts';
import { barSolid, type Obstacle } from '../obstacles.ts';
import { partSolids, knobSolids } from '../partObstacles.ts';
import type { PickPanel, Picker } from '../picker.ts';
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
  things: DeskThings;
  speakers: SpeakerJacks;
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

/** Whether this id of the scene is a device's or the speakers', which have no modules. */
const deviceOf = (desk: DeskScene, id: string) =>
  id === SPEAKERS || desk.things.some(thing => thing.id === id && thing.kind === 'gear');

export function createPatching({
  cables,
  held,
  counts,
  stand,
  picker,
  model,
  things,
  speakers,
  surroundings,
  props,
  moving,
}: PatchingParts): Patching {
  const anchors = new Map<string, CableAnchor>();
  /** Where the jacks are when every module is where it belongs. Cables hang from there, whatever is shown. */
  let homeAnchors: ReadonlyMap<string, CableAnchor> = new Map();
  let seats: CableSeats = seatCables([], anchors);
  /** Pointing somewhere else changes none of the inviting jacks, so they are kept. */
  let known: { hand: CableInHand; project: Project; seats: CableSeats; among: string; jacks: LitJack[] } | null = null;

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

  /** The cables of the rack at hand, and on a desk those of the other racks and between things. */
  const allCables = (project: Project, desk: DeskScene | null | undefined): readonly Connection[] => {
    if (!desk) return project.patch.connections;
    const racks = desk.things.flatMap(thing =>
      thing.kind === 'rack' && thing.id !== desk.atHand
        ? thing.project.patch.connections.map(({ id, from, to, color }) => ({
            id: scoped(thing.id, id),
            color,
            from: { instanceId: scoped(thing.id, from.instanceId), portId: from.portId },
            to: { instanceId: scoped(thing.id, to.instanceId), portId: to.portId },
          }))
        : [],
    );
    return [...project.patch.connections, ...racks, ...deskConnections(desk)];
  };
  /** The jacks of everything on a desk but the rack at hand, and where loose plugs lie. */
  const collectDesk = (desk: DeskScene) => {
    const hand = things.hand();
    for (const { id, kind, unit } of things.standing()) {
      if (unit === hand) continue;
      if (kind === 'gear') {
        unit.collectAnchors(anchors);
        continue;
      }
      const own = new Map<string, CableAnchor>();
      unit.collectAnchors(own);
      for (const [key, anchor] of own) anchors.set(scoped(id!, key), anchor);
    }
    speakers.collectAnchors(anchors);
    const beside = new Map<string, number>();
    for (const cable of desk.cables)
      for (const side of ['from', 'to'] as const) {
        if (!cable.loose[side]) continue;
        const { thing } = cable[side],
          box = things.of(thing)?.unit.footprint().case,
          at = beside.get(thing) ?? 0;
        if (!box) continue;
        beside.set(thing, at + 1);
        anchors.set(endpointKey({ instanceId: LOOSE, portId: scoped(cable.id, side) }), {
          position: new THREE.Vector3(box.max.x + 35, surroundings.layout.desk.topY + 4, box.max.z - 20 - at * 18),
          normal: new THREE.Vector3(0, 1, 0),
        });
      }
  };
  /**
   * Which jacks the cable in hand could go into. The rack at hand knows that for itself; with its other end elsewhere on
   * the desk, the desk does.
   */
  const invited = (hand: CableInHand) => {
    const { project, desk } = props(),
      plugged = desk?.cableInHand?.plugged,
      elsewhere = !!desk && (!!desk.cableInHand?.cable || (!!plugged && plugged.thing !== desk.atHand));
    return (instanceId: string, portId: string) => {
      const { thing, own } = unscoped(instanceId);
      if (thing !== null) return !!desk?.invites({ thing, instance: own, port: portId });
      if (desk && deviceOf(desk, own)) return desk.invites({ thing: own, port: portId });
      return elsewhere
        ? desk.invites({ thing: desk.atHand, instance: instanceId, port: portId })
        : invites(project, hand, { instanceId, portId });
    };
  };
  /** Every panel with jacks, under the ids the cables know it by. */
  const jackPanels = (): PickPanel[] => {
    if (!props().desk) return [...model.panels.values()];
    const hand = things.hand();
    return [
      ...things
        .standing()
        .flatMap(({ id, kind, unit }) =>
          [...unit.panels.values()].map(panel =>
            kind === 'rack' && unit !== hand ? { ...panel, instanceId: scoped(id!, panel.instanceId) } : panel,
          ),
        ),
      ...speakers.panels(),
    ];
  };

  return {
    anchors,
    seats: () => seats,
    hang(atHome) {
      const { project, presentation, cableInHand, resizingCase, animations, desk } = props(),
        connections = allCables(project, desk);
      anchors.clear();
      model.modules.collectAnchors(anchors);
      model.external.collectAnchors(anchors);
      if (desk) collectDesk(desk);
      const knobs = knobSolids(jackPanels());
      seats = seatCables(connections, anchors, held.shows(cableInHand) ? cableInHand : null, knobs);
      const handed = held.sync({
        project,
        hand: cableInHand,
        seats,
        obstacles: cableInHand ? handObstacles() : [],
        line: cables.line,
        animated: animations,
        holderPlug: stand.plug,
      });
      if (handed) seats = seatCables(connections, anchors, null, knobs);
      counts.sync(seats);
      counts.object.visible = presentation.cables === 'all';
      const inHand = held.shows(cableInHand) && cableInHand?.kind === 'replug' ? cableInHand.cableId : null;
      if (atHome) homeAnchors = new Map(anchors);
      const unsettled = atHome ? moving() : null,
        carried = desk?.inHand?.thing;
      /** Whether this end is on the way: its module is, or the thing it is on is in the hand. */
      const onTheWay = ({ instanceId }: Endpoint) =>
        !!unsettled?.has(instanceId) ||
        (!!carried &&
          (unscoped(instanceId).thing ?? (deviceOf(desk!, instanceId) ? instanceId : desk!.atHand)) === carried);
      const loose = new Set(
        unsettled?.size || carried
          ? connections.filter(({ from, to }) => onTheWay(from) || onTheWay(to)).map(({ id }) => id)
          : [],
      );
      cables.sync({
        connections,
        seats: atHome
          ? seats
          : seatCables(connections, homeAnchors, held.shows(cableInHand) ? cableInHand : null, knobs),
        obstacles:
          atHome && handOf(props()) !== 'modules' && !resizingCase && !carried
            ? surroundings.restingObstacles()
            : surroundings.hungOver,
        floors: cableFloors(
          surroundings.layout,
          things.standing().flatMap(({ unit }) => [...unit.footprint().beside.gear.values()]),
        ),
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
        among = within ? [...within].join() : '',
        takes = invited(hand);
      if (known?.hand === hand && known.project === project && known.seats === seats && known.among === among)
        return known.jacks;
      // Each ring lies on its own jack, also where plugs stand on it: it is what the pointer has to meet.
      const jacks = jackPanels()
        .filter(({ instanceId }) => !within || within.has(instanceId))
        .flatMap(({ instanceId, object, sites }) => {
          const scale = object.matrixWorld.getMaxScaleOnAxis(),
            normal = new THREE.Vector3(0, 0, 1).transformDirection(object.matrixWorld);
          return sites.flatMap(site =>
            site.kind === 'port' && takes(instanceId, site.id)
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
      known = { hand, project, seats, among, jacks };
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
