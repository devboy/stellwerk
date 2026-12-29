import * as THREE from 'three';
import { SPEAKERS, type Endpoint } from '../../generated/contracts.ts';
import { leadInHand, type CableInHand, type CableSide } from '../../model/cableInHand.ts';
import { equalEndpoints } from '../../model/projectIndex.ts';
import { cableRings } from '../../model/jackRing.ts';
import type { PlugTarget } from '../../model/patchTarget.ts';
import { cableFloors } from '../deskGear.ts';
import type { DeskScene } from '../../views/desk.ts';
import { scoped, unscoped } from '../../model/desk/ends.ts';
import { cableIdentity, deskConnections, endpointOf, LOOSE } from '../../model/desk/wiring.ts';
import type { DeskOverlay } from '../desk/overlay.ts';
import type { Backs } from '../desk/flap.ts';
import type { DeskThings, Standing } from './deskThings.ts';
import type { SpeakerJacks } from './speakerJacks.ts';
import { plugTail } from '../cableBody.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { endpointKey, seatCables, seatKey, type CableSeats } from '../cableSeats.ts';
import type { CableStand } from '../cableStand.ts';
import { handPose } from '../handPose.ts';
import type { HeldCable } from '../heldCable.ts';
import type { LitJack } from '../jackLights.ts';
import { createCableFrames, sharedFrame, type CableFrame } from '../cableFrames.ts';
import { sceneJacks, type SceneJack } from '../sceneJacks.ts';
import { amongNeighbours, barSolid, type Obstacle } from '../obstacles.ts';
import { partSolids, knobSolids } from '../partObstacles.ts';
import type { PickPanel, Picker } from '../picker.ts';
import { handOf } from '../../views/deskHandlers.ts';
import type { createStackCounts } from '../stackCounts.ts';
import type { AtHand } from './rackAtHand.ts';
import type { Surroundings } from './surroundings.ts';
import type { Scene3DProps } from './updates.ts';
import { patchOf } from '../../views/scene.ts';
import type { Patched } from '../../model/patched.ts';

export type PatchingParts = {
  cables: CableLayer;
  held: HeldCable;
  counts: ReturnType<typeof createStackCounts>;
  stand: CableStand;
  picker: Picker;
  model: AtHand;
  things: DeskThings;
  speakers: SpeakerJacks;
  /** The backs that are folded out, which take their jacks with them. */
  backs: Backs;
  overlay: DeskOverlay;
  surroundings: Surroundings;
  props(): Scene3DProps;
  /** Modules that are on their way, whose cables hang loosely. */
  moving(): ReadonlySet<string>;
};

/** The cables: seated on the jacks wherever those are now, in the hand, or about to be plugged in. */
export type Patching = {
  /** Where every jack is now: what every cable end, plugged or in the hand, is placed by. */
  anchors: ReadonlyMap<string, CableAnchor>;
  seats(): CableSeats;
  /** Every jack of the scene as it is now. */
  jacks(): ReadonlyMap<string, SceneJack>;
  /** The front that has this jack now. */
  panelOfJack(instanceId: string, portId: string): PickPanel | undefined;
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
  backs,
  overlay,
  surroundings,
  props,
  moving,
}: PatchingParts): Patching {
  const anchors = new Map<string, CableAnchor>();
  /** Where the jacks are when every module is where it belongs. Cables hang from there, whatever is shown. */
  let homeAnchors: ReadonlyMap<string, CableAnchor> = new Map();
  /**
   * And where the things of the desk stand then. A cable within one thing is kept in that thing's frame, which has to be
   * the one its jacks were read in, also while a view has the thing somewhere else.
   */
  const homeStands = new WeakMap<THREE.Object3D, THREE.Matrix4>();
  let seats: CableSeats = seatCables([], anchors);
  const frames = createCableFrames();
  /** Worked out when first asked for, until the cables are hung anew. */
  let listed: ReadonlyMap<string, SceneJack> | null = null;
  /** Pointing somewhere else changes none of the inviting jacks, so they are kept. */
  let known: { hand: CableInHand; project: Patched; seats: CableSeats; among: string; jacks: LitJack[] } | null = null;

  /** The cable in hand is seen up close, so it also rests on knobs and on the plugs of all others. */
  const handObstacles = (): Obstacle[] => {
    const { cableInHand } = props(),
      own = cableInHand?.kind === 'replug' ? cableInHand.cableId : 'new';
    return [
      ...surroundings.obstacles,
      partSolids(model.panels.values()),
      amongNeighbours(
        [...seats.plugs]
          .filter(([key]) => !key.startsWith(own))
          .map(([, seat]) => barSolid(seat.position, plugTail(seat).position, 4)),
      ),
    ];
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
    backs.collectAnchors(anchors);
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
      ...backs.panels(),
    ];
  };
  const jacks = () => (listed ??= sceneJacks(jackPanels(), anchors));

  /** The thing of the desk this id of the scene is on; none for the speakers and for loose ends. */
  const thingOf = (instanceId: string) => {
    const { desk } = props();
    if (!desk) return things.standing()[0];
    if (instanceId === SPEAKERS || instanceId === LOOSE) return undefined;
    const thing = unscoped(instanceId).thing ?? (deviceOf(desk, instanceId) ? instanceId : desk.atHand);
    return thing === null ? undefined : things.of(thing);
  };

  return {
    anchors,
    seats: () => seats,
    jacks,
    panelOfJack: (instanceId, portId) => jacks().get(endpointKey({ instanceId, portId }))?.panel,
    hang(atHome) {
      listed = null;
      const { opened, presentation, cableInHand, rack, animations, desk } = props(),
        project = patchOf(props()),
        connections = desk ? deskConnections(project, desk) : project.patch.connections;
      anchors.clear();
      model.modules.collectAnchors(anchors);
      if (desk) collectDesk(desk);
      const knobs = knobSolids(jackPanels());
      if (atHome)
        for (const { unit } of things.standing()) homeStands.set(unit.object, unit.object.matrixWorld.clone());
      const standOf = ({ object }: Standing['unit']) => (!atHome && homeStands.get(object)) || object.matrixWorld;
      const standsAt = (instanceId: string) => {
        const unit = thingOf(instanceId)?.unit;
        return unit ? standOf(unit) : null;
      };
      seats = seatCables(connections, anchors, held.shows(cableInHand) ? cableInHand : null, knobs, standsAt);
      const plugged = desk?.cableInHand?.plugged;
      const handed = held.sync({
        project,
        connections,
        plugged: plugged ? endpointOf(plugged, desk!.atHand) : null,
        hand: cableInHand,
        seats,
        obstacles: cableInHand ? handObstacles() : [],
        line: cables.line,
        animated: animations,
        holderPlug: stand.plug,
        lead: cableInHand ? leadInHand(project, cableInHand) : undefined,
      });
      if (handed) seats = seatCables(connections, anchors, null, knobs, standsAt);
      counts.sync(seats);
      counts.object.visible = presentation.cables === 'all';
      const inHand = held.shows(cableInHand) && cableInHand?.kind === 'replug' ? cableInHand.cableId : null;
      if (atHome) homeAnchors = new Map(anchors);
      const unsettled = atHome ? moving() : null,
        carried = desk?.inHand?.thing;
      const endsOn = (matches: (end: Endpoint) => boolean) =>
        new Set(connections.filter(({ from, to }) => matches(from) || matches(to)).map(({ id }) => id));
      /** Cables at modules that are on their way hang loosely. */
      const loose: ReadonlySet<string> = unsettled?.size
        ? endsOn(({ instanceId }) => unsettled.has(instanceId))
        : new Set();
      /** Whether this is on a thing that is carried or still on its way down. */
      const aloft = ({ instanceId }: Endpoint) => {
        const id = thingOf(instanceId)?.id;
        return !!id && (id === carried || overlay.liftOf(id) > 0);
      };
      const stretched: ReadonlySet<string> = desk ? endsOn(aloft) : new Set();
      const resting = atHome && handOf(props()) !== 'modules' && !rack?.resizingCase && !carried;
      const framed = new Map<Standing['unit'], CableFrame>();
      const frameAt = ({ instanceId }: Endpoint) => {
        const unit = thingOf(instanceId)?.unit;
        if (!unit) return null;
        let frame = framed.get(unit);
        if (!frame)
          framed.set(unit, (frame = { ...frames.of(unit, resting, surroundings.arranged), matrix: standOf(unit) }));
        return frame;
      };
      cables.sync({
        // A desk is told apart by its first rack, which stays the first whichever rack is at hand.
        desk: desk?.things.find(thing => thing.kind === 'rack')?.rack ?? opened,
        connections,
        identity: desk ? cableIdentity(project, desk) : id => id,
        frame: ({ from, to }) => sharedFrame(frameAt(from), frameAt(to)),
        stretched,
        seats: atHome
          ? seats
          : seatCables(connections, homeAnchors, held.shows(cableInHand) ? cableInHand : null, knobs, standsAt),
        obstacles: resting ? surroundings.restingObstacles() : surroundings.hungOver,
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
      for (const { id, from, to } of top ? patchOf(props()).patch.connections : [])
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
      const project = patchOf(props()),
        among = within ? [...within].join() : '';
      if (known?.hand === hand && known.project === project && known.seats === seats && known.among === among)
        return known.jacks;
      // Each ring lies on its own jack, also where plugs stand on it: it is what the pointer has to meet.
      const ringed = cableRings(project, props().desk, hand),
        inviting = [...jacks().values()].flatMap(({ instanceId, portId, seat, scale }) => {
          const ring = seat && (!within || within.has(instanceId)) ? ringed({ instanceId, portId }) : null;
          return ring ? [{ seat: seat!, scale, ring }] : [];
        });
      known = { hand, project, seats, among, jacks: inviting };
      return inviting;
    },
    aimHand(ray, jack, cameraMoves) {
      const reference = held.reference(),
        key = jack && endpointKey(jack),
        anchor = key ? seats.next.get(key) : undefined;
      if (reference)
        held.aim(
          handPose(
            ray,
            picker,
            reference,
            // A held plug waits behind the one in the jack; a clip has its own side of the pin.
            anchor ? { anchor, taken: anchor.socket !== 'pin' && (seats.counts.get(key!) ?? 0) > 0 } : null,
          ),
          cameraMoves,
        );
    },
    plugIn(jack) {
      const seat = seats.next.get(endpointKey(jack));
      if (seat) held.pushIn(jack, seat);
    },
  };
}
