import * as THREE from 'three';
import type { CableSide } from '../../model/cableInHand.ts';
import { REST_MS } from '../../views/cableEmphasis.ts';
import type { ModuleInPicture } from '../../views/focus/followModule.ts';
import { HP_MM } from '../../generated/contracts.ts';
import { patchOf, type SceneProps } from '../../views/scene.ts';
import type { CableSpot, ScreenBox, ScreenPoint } from '../../overlays/placement.ts';
import { uprightRows } from '../../model/caseSizes.ts';
import type { RowOnScreen } from '../../casing/places.ts';
import type { Cabinet } from '../cabinet.ts';
import type { CableLayer } from '../cableLayer.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { seatKey, type CableSeats } from '../cableSeats.ts';
import { cornersInPicture, moduleInPicture, panelBox, pointBox, type RowSurface } from '../highlights.ts';
import type { PickPanel, Picker } from '../picker.ts';
import type { HoverTarget } from '../pointerInput.ts';
import { createRackSight } from '../rackSight.ts';
import { cableSpot } from './cableSpot.ts';
import { boxInPicture, rowInPicture, viewportOf, widthInPicture, type Viewport } from './screenSpace.ts';

/** The selected module, the selected cable, and what the pointer is over. */
export type ScreenPlaces = {
  module: ScreenBox | null;
  cable: CableSpot | null;
  hovered: ScreenBox | null;
  plugs: Record<CableSide, ScreenBox | null>;
  focused: ModuleInPicture | null;
  /** The thing of the desk that is in hand or chosen, and where the + stands. */
  thing: ScreenBox | null;
  thingId: string | null;
  plus: ScreenPoint | null;
  /** The request to the camera, by its number, that has led to this picture; null while the camera is on its way. */
  answers: number | undefined | null;
};

/** What the picture tells the page about itself. */
export type Reports = {
  /** Where on the screen the things are that have something written beside them, told with every frame. */
  onPlacesMoved(places: ScreenPlaces, view: ScreenBox): void;
  /** Whether the cable holder can be seen and reached in the picture. */
  onHolderSeen(seen: boolean): void;
  /** Whether enough of the rack is in the picture to find the way back to it. */
  onRackInView(inView: boolean): void;
};

export type Seen = {
  host: HTMLElement;
  camera: THREE.PerspectiveCamera;
  picker: Picker;
  cables: CableLayer;
  holderBounds(): THREE.Box3;
  rows: RowSurface;
  props(): SceneProps;
  panel(instanceId: string): PickPanel | undefined;
  patching: {
    anchors: ReadonlyMap<string, CableAnchor>;
    seats(): CableSeats;
    panelOfJack(instanceId: string, portId: string): PickPanel | undefined;
  };
  cabinet(): Cabinet | undefined;
  /** Where that case stands in the world. */
  stands(): THREE.Matrix4;
  hovered(): HoverTarget | null;
  /** What stands beside the module in focus, while it has a place in the picture at all. */
  besideFocus(): readonly string[] | 'travelling' | null;
  /** Whether a special view has the rack, which is then not lost however little of it is in the picture. */
  elsewhere(): boolean;
  /** The space of the thing in hand or chosen, the + in the world, and the chosen cable between things. */
  desk(): { thing: THREE.Box3 | null; thingId: string | null; plus: THREE.Vector3 | null; cable: string | null };
  /** Where this jack of a device will be once the back it is on stands, or null if that is where it is. */
  risenJack(thing: string, port: string): CableAnchor | null;
  /** The request to the camera that the picture is the answer to, or null while it is on its way. */
  answers(): number | undefined | null;
  /** Whether the signal flow has the desk: its things are not where their handles would act on them. */
  flow(): boolean;
};

/** The signal flow shows the patch alone, without a handle of the desk or of a rack on it. */
const NO_HANDLES = { thing: null, thingId: null, plus: null, cable: null };

/** Smaller than this the holder is hard to hit, and the one at the edge takes over. */
const HOLDER_SEEN_PX = 40;

export function createReporting(seen: Seen, reports: Reports): { report(): void; dispose(): void } {
  const { host, camera, cables, holderBounds, rows, props } = seen;
  const sight = createRackSight(seen.picker);
  let holderSeen = false,
    rackInView = true,
    looking: number | undefined,
    reportedAt = 0,
    disposed = false;
  /** Where on the selected cable the user took it. */
  let cablePlace: { id: string; part: number } | null = null;

  /** The part of the selected cable the user pointed at, or its middle if it was selected elsewhere. */
  const placeOnCable = (id: string): THREE.Vector3 | null => {
    const line = cables.line(id),
      hovered = seen.hovered();
    if (!line) return null;
    if (cablePlace?.id !== id) {
      const at = hovered?.cable?.id === id ? hovered.cable.at : null;
      const nearest = at
        ? line.reduce(
            (best, point, index) => (point.distanceToSquared(at) < line[best]!.distanceToSquared(at) ? index : best),
            0,
          )
        : line.length >> 1;
      cablePlace = { id, part: nearest / (line.length - 1) };
    }
    return line[Math.round(cablePlace.part * (line.length - 1))]!;
  };
  /** Where the hovered jack or cable is, for the name beside it. */
  const hoveredPlace = (): THREE.Vector3 | null => {
    const hovered = seen.hovered();
    if (hovered?.cable) return hovered.cable.at;
    const id = hovered?.instanceId ?? '',
      panel = hovered?.site?.kind === 'port' ? seen.patching.panelOfJack(id, hovered.site.id) : seen.panel(id),
      site = panel?.sites.find(({ kind, id }) => kind === hovered?.site?.kind && id === hovered.site.id);
    return panel && site ? new THREE.Vector3(site.x, site.y, 0).applyMatrix4(panel.object.matrixWorld) : null;
  };
  const isTurned = (id: string) => patchOf(props()).instances.find(instance => instance.id === id)?.rotationDeg === 180;
  /** The module in focus and those beside it, which have no place in the picture until they have all arrived. */
  const focusInPicture = (focused: PickPanel, view: Viewport): ModuleInPicture | null => {
    const module = moduleInPicture(focused, isTurned(focused.instanceId), camera, view),
      beside = seen.besideFocus();
    if (!module || !beside) return module;
    if (beside === 'travelling') return { ...module, neighbours: new Map() };
    return {
      ...module,
      neighbours: new Map(
        beside.flatMap(id => {
          const panel = seen.panel(id),
            corners = panel && cornersInPicture(panel, isTurned(id), camera, view);
          return corners ? [[id, corners] as const] : [];
        }),
      ),
    };
  };
  /** Where the menu of this cable opens, whatever is still coming up under it. */
  const spotOf = (cable: string, view: Viewport): CableSpot | null => {
    const taken = placeOnCable(cable),
      line = cables.line(cable);
    if (!taken || !line) return null;
    const between = props().desk?.cables.find(({ id }) => id === cable),
      { plugs } = seen.patching.seats();
    const ends = (['from', 'to'] as const).flatMap(side => {
      const now = plugs.get(seatKey(cable, side)),
        settled = between && seen.risenJack(between[side].thing, between[side].port);
      return now ? [{ now, settled: settled ?? now }] : [];
    });
    return cableSpot({ cable, taken, line, ends }, seen.patching.anchors.values(), camera, view);
  };
  const reportPlaces = () => {
    const view = viewportOf(host),
      { menuCableId, rack } = props(),
      { selectedInstanceId, focusedId } = rack ?? {},
      project = patchOf(props());
    const { thing, thingId, plus, cable: between } = seen.flow() ? NO_HANDLES : seen.desk(),
      // The menu belongs to a cable of the rack or to one between things.
      menued = menuCableId ?? between;
    const chosen = project.patch.connections.find(({ id }) => id === menuCableId),
      focused = seen.panel(focusedId ?? '');
    const plugAt = (side: CableSide) => {
      const seat = chosen && seen.patching.seats().plugs.get(seatKey(chosen.id, side));
      return seat ? pointBox(seat.position.clone().addScaledVector(seat.normal, 9), camera, view, 9) : null;
    };
    const panel = seen.panel(selectedInstanceId ?? ''),
      hoveredAt = hoveredPlace(),
      at = plus && pointBox(plus, camera, view, 0);
    reports.onPlacesMoved(
      {
        thing: thing && boxInPicture(thing, camera, view),
        plus: at && { left: at.left, top: at.top },
        module: panel ? panelBox(panel, camera, view) : null,
        thingId,
        cable: menued ? spotOf(menued, view) : null,
        hovered: hoveredAt && pointBox(hoveredAt, camera, view, 14),
        plugs: { from: plugAt('from'), to: plugAt('to') },
        focused: focused ? focusInPicture(focused, view) : null,
        answers: seen.answers(),
      },
      { left: 0, top: 0, right: view.width, bottom: view.height },
    );
  };
  const reportHolder = () => {
    const width = widthInPicture(holderBounds(), camera, viewportOf(host)),
      visible = width !== null && width > HOLDER_SEEN_PX;
    if (visible !== holderSeen) reports.onHolderSeen((holderSeen = visible));
  };
  /** Tells once the camera rests whether the rack is still in view. */
  const lookForRack = () => {
    looking = undefined;
    if (disposed) return;
    if (performance.now() - reportedAt < REST_MS) {
      looking = window.setTimeout(lookForRack, REST_MS);
      return;
    }
    const cabinet = seen.cabinet(),
      inView = seen.elsewhere() || !cabinet || sight.inView(camera, cabinet, seen.stands());
    if (inView !== rackInView) reports.onRackInView((rackInView = inView));
  };
  /** Tells the handles of case mode where the upright rows are. */
  const reportCase = () => {
    const { rack } = props(),
      report = rack?.reportCase;
    if (!report) return;
    const view = viewportOf(host),
      { left, top } = host.getBoundingClientRect();
    report(
      uprightRows(rack.project.case).flatMap(({ id, capacityHp }) => {
        const surface = rows(id),
          corners = surface && rowInPicture(surface, capacityHp * HP_MM, camera, view);
        return corners
          ? [
              {
                id,
                hp: capacityHp,
                corners: corners.map(at => ({
                  x: at.left + left,
                  y: at.top + top,
                })) as unknown as RowOnScreen['corners'],
              },
            ]
          : [];
      }),
    );
  };
  return {
    /** Has to follow every change of the picture. */
    report() {
      reportedAt = performance.now();
      reportHolder();
      looking ??= window.setTimeout(lookForRack, REST_MS);
      reportPlaces();
      reportCase();
    },
    dispose() {
      disposed = true;
      window.clearTimeout(looking);
    },
  };
}
