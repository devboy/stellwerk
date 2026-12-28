import { endpointOf } from '../model/desk/wiring.ts';
import * as THREE from 'three';
import type { Connection } from '../generated/contracts.ts';
import { heldCable, type CableSide } from '../model/cableInHand.ts';
import { slotTravel } from '../hardware/controlFootprint.ts';
import { resolveControlPhysicalSite } from '../hardware/physicalControlBinding.ts';
import type { RowStretch } from '../model/moduleInHand.ts';
import { HP_MM } from '../generated/contracts.ts';
import { indexProject } from '../model/projectIndex.ts';
import { patchOf, type SceneProps, type SceneRack } from '../views/scene.ts';
import { joinedOutputs } from '../model/stacks.ts';
import type { ModuleInPicture } from '../views/focus/followModule.ts';
import type { ScreenBox, ScreenPoint } from '../overlays/placement.ts';
import type { RimLook } from './cableRim.ts';
import { capShape, panelShape, siteShape, type FrameLook, type FrameTarget } from './highlightFrames.ts';
import { PANEL_FRONT_Z, ringRadiusMm } from './hardwareParts.ts';
import type { PickPanel } from './picker.ts';
import type { HoverTarget } from './pointerInput.ts';

export type Highlights = { frames: FrameTarget[]; rims: Map<string, RimLook> };

/** The rows of the case as something to draw on. */
export type RowSurface = (rowId: string) => { host: THREE.Object3D; left: number; top: number; height: number } | null;
/** Where a module in the hand would lie on the desk, as something to draw on. */
export type DeskLanding = (instanceId: string) => { object: THREE.Object3D; width: number; height: number } | null;

const MARKED = { added: 'landing', removed: 'blocked', moved: 'shifting' } as const;

function rowFrame(
  surface: RowSurface,
  { rowId, xHp, hp }: Pick<RowStretch, 'rowId' | 'xHp' | 'hp'>,
  look: FrameLook,
): FrameTarget | null {
  const row = surface(rowId),
    width = hp * HP_MM;
  return (
    row && {
      key: `row:${rowId}:${xHp}:${hp}:${look}`,
      host: row.host,
      look,
      shape: {
        x: row.left + xHp * HP_MM + width / 2,
        y: row.top - row.height / 2,
        outline: {
          shape: 'rect',
          halfWidthMm: width / 2 - 0.4,
          halfHeightMm: row.height / 2 - 2.5,
          cornerMm: 0.6,
          angleDeg: 0,
        },
      },
    }
  );
}

/** Where the modules in hand would fit, and what a click would do. */
function handFrames(
  { modulesInHand: hand, drop, fitting, project }: SceneRack,
  surface: RowSurface,
  panelOf: (instanceId: string) => PickPanel | undefined,
  onDesk: DeskLanding,
): FrameTarget[] {
  if (!hand) return [];
  const { definitionOf } = indexProject(project),
    hpOf = (id: string) => definitionOf(id)?.hp ?? 1;
  // Modules that make room may go where there was room before.
  const taken = ({ rowId, xHp, hp }: RowStretch) =>
    (drop?.displaced ?? []).some(({ id, to }) => to.rowId === rowId && to.xHp < xHp + hp && xHp < to.xHp + hpOf(id));
  const found: (FrameTarget | null)[] = fitting
    .filter(stretch => !taken(stretch))
    .map(stretch => rowFrame(surface, stretch, 'fitting'));
  const own = (id: string, look: FrameLook) => {
    const panel = panelOf(id);
    return panel
      ? { key: `module:${id}`, host: panel.object, shape: panelShape(panel.width, panel.height), look }
      : null;
  };
  if (drop && drop.aim.on !== 'nowhere')
    for (const id of hand.ids) found.push(own(id, drop.error ? 'refused' : 'held'));
  for (const { id } of drop?.displaced ?? []) found.push(own(id, 'shifting'));
  if (drop?.aim.on === 'row')
    for (const { instanceId, rowId, xHp } of drop.placements) {
      if (hand.ids.includes(instanceId))
        found.push(rowFrame(surface, { rowId, xHp, hp: hpOf(instanceId) }, drop.error ? 'blocked' : 'landing'));
    }
  if (drop?.aim.on === 'desk' && !drop.error)
    for (const id of hand.ids) {
      const spot = onDesk(id);
      if (spot)
        found.push({
          key: `desk:${id}`,
          host: spot.object,
          shape: panelShape(spot.width, spot.height),
          look: 'landing',
        });
    }
  // These lie in the rack or on the desk, so what hangs from the hand covers them.
  return found.flatMap(frame => (frame ? [{ ...frame, covered: true }] : []));
}

/** What stands out because it is selected, pointed at, in the hand or about to be plugged into. */
export function highlightsFor(
  props: SceneProps,
  hovered: HoverTarget | null,
  panelOf: (instanceId: string) => PickPanel | undefined,
  /** The front that has a jack now, which on a desk may be a device's or a speaker's. */
  panelOfJack: (instanceId: string, portId: string) => PickPanel | undefined,
  surface: RowSurface,
  onDesk: DeskLanding,
): Highlights {
  const frames = new Map<string, FrameTarget>(),
    rims = new Map<string, RimLook>();
  const { selectedCableIds, menuCableId, cableInHand, rack } = props,
    { selectedIds = [], selectedInstanceId, part, focusedId } = rack ?? {},
    project = patchOf(props);
  for (const id of selectedIds) {
    const panel = panelOf(id);
    // In focus the light on the module says enough.
    if (panel && id !== focusedId)
      frames.set(id, {
        key: `module:${id}`,
        host: panel.object,
        shape: panelShape(panel.width, panel.height),
        look: id === selectedInstanceId ? 'primary' : 'companion',
      });
  }
  const mark = (instanceId: string, kind: 'port' | 'control', id: string, look: FrameLook) => {
    const panel = kind === 'port' ? panelOfJack(instanceId, id) : panelOf(instanceId);
    const outline = panel?.outlines[kind === 'port' ? 'ports' : 'controls'].get(id),
      key = `${kind}:${instanceId}:${id}`;
    if (!panel || !outline) return;
    frames.set(key, { key, host: panel.object, shape: siteShape(outline), look });
    const instance = outline.cap && project.instances.find(item => item.id === instanceId),
      site = panel.sites.find(item => item.kind === 'control' && item.id === id);
    const cap = instance && site?.kind === 'control' ? capShape(outline, slotTravel(site.control, instance)) : null;
    if (cap) frames.set(`${key}:cap`, { key: `${key}:cap`, host: panel.object, shape: cap, look: 'cap' });
  };
  let joined: ReturnType<typeof joinedOutputs> | undefined;
  /** `end` is the plug pointed at; it stands out more than the other one. */
  const markCable = (cable: Connection, look: RimLook, end?: CableSide) => {
    rims.set(cable.id, look);
    joined ??= joinedOutputs(project);
    for (const side of ['from', 'to'] as const) {
      const warns = joined(cable[side]);
      mark(
        cable[side].instanceId,
        'port',
        cable[side].portId,
        warns ? 'warning' : !end || end === side ? 'part' : 'hovered',
      );
    }
  };
  const cableOf = (id: string | null | undefined) =>
    id ? project.patch.connections.find(cable => cable.id === id) : undefined;

  /** The jack in reach of the cable in the hand, with a ring larger than those of the others. */
  const aimAt = (instanceId: string, id: string) => {
    const panel = panelOfJack(instanceId, id),
      site = panel?.sites.find(item => item.kind === 'port' && item.id === id);
    if (!panel || site?.kind !== 'port') return;
    const radiusMm = ringRadiusMm(site.socket) * 1.3,
      key = `aimed:${instanceId}:${id}`;
    frames.set(key, {
      key,
      host: panel.object,
      look: 'aimed',
      shape: {
        x: site.x,
        y: site.y,
        raised: site.seat - PANEL_FRONT_Z,
        outline: { shape: 'circle', radiusMm, innerRadiusMm: 0 },
      },
    });
  };
  if (hovered?.site && hovered.instanceId) {
    if (cableInHand && hovered.site.kind === 'port') aimAt(hovered.instanceId, hovered.site.id);
    else mark(hovered.instanceId, hovered.site.kind, hovered.site.id, 'hovered');
  }
  if (part?.kind === 'port') mark(part.instanceId, 'port', part.id, 'part');
  else if (part) {
    const { definitionOf } = indexProject(project);
    const site = resolveControlPhysicalSite(definitionOf(part.instanceId)?.controls ?? [], part.id);
    if (site) mark(part.instanceId, 'control', site.id, 'part');
  }
  const pointed = cableOf(hovered?.cable?.id);
  if (pointed) markCable(pointed, 'hovered', hovered?.cable?.side);
  // Without a menu, something else is going on than the selection.
  if (menuCableId)
    for (const chosen of project.patch.connections.filter(({ id }) => selectedCableIds.has(id)))
      markCable(chosen, 'selected', hovered?.cable?.id === chosen.id ? hovered.cable.side : undefined);
  const { desk } = props,
    away = desk?.cableInHand?.plugged;
  if (desk?.chosen?.on === 'jack') mark(desk.chosen.thing, 'port', desk.chosen.id, 'primary');
  const plugged = (cableInHand && heldCable(project, cableInHand)?.plugged) || (away && endpointOf(away, desk.atHand));
  if (plugged) mark(plugged.instanceId, 'port', plugged.portId, 'hovered');
  const marked = (rack?.marks ?? []).flatMap(mark => {
    if ('cableId' in mark) {
      rims.set(mark.cableId, 'selected');
      return [];
    }
    return rowFrame(surface, mark, MARKED[mark.kind]) ?? [];
  });
  return { frames: [...frames.values(), ...(rack ? handFrames(rack, surface, panelOf, onDesk) : []), ...marked], rims };
}

const corner = new THREE.Vector3();
type View = { width: number; height: number };

/** The box these points fill on the screen, or null while one of them is behind the camera. */
function boxAround(points: Iterable<THREE.Vector3>, camera: THREE.PerspectiveCamera, view: View): ScreenBox | null {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const point of points) {
    corner.copy(point).applyMatrix4(camera.matrixWorldInverse);
    if (corner.z > -camera.near) return null;
    corner.applyMatrix4(camera.projectionMatrix);
    const left = ((corner.x + 1) / 2) * view.width,
      top = ((1 - corner.y) / 2) * view.height;
    box.left = Math.min(box.left, left);
    box.right = Math.max(box.right, left);
    box.top = Math.min(box.top, top);
    box.bottom = Math.max(box.bottom, top);
  }
  return box;
}

const cornersOf = ({ object, width, height }: PickPanel) =>
  [
    [0, 0],
    [width, 0],
    [width, -height],
    [0, -height],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(object.matrixWorld));
export const panelBox = (panel: PickPanel, camera: THREE.PerspectiveCamera, view: View) =>
  boxAround(cornersOf(panel), camera, view);

/** The corners of a module in the picture, clockwise from the top left as it is seen. Null if one is behind the camera. */
export function cornersInPicture(
  panel: PickPanel,
  turned: boolean,
  camera: THREE.PerspectiveCamera,
  view: View,
): readonly ScreenPoint[] | null {
  const corners = cornersOf(panel)
    .map(point => boxAround([point], camera, view))
    .filter(box => box !== null)
    .map(({ left, top }) => ({ left, top }));
  if (corners.length < 4) return null;
  return turned ? [corners[2]!, corners[3]!, corners[0]!, corners[1]!] : corners;
}

/** Where a module and its parts are in the picture, for what is written around it. */
export function moduleInPicture(
  panel: PickPanel,
  turned: boolean,
  camera: THREE.PerspectiveCamera,
  view: View,
): ModuleInPicture | null {
  const at = (point: THREE.Vector3): ScreenPoint | null => {
    const box = boxAround([point], camera, view);
    return box && { left: box.left, top: box.top };
  };
  const corners = cornersInPicture(panel, turned, camera, view);
  if (!corners) return null;
  const places = (kind: 'port' | 'control') =>
    new Map(
      panel.sites
        .filter(site => site.kind === kind)
        .flatMap(site => {
          const place = at(new THREE.Vector3(site.x, site.y, 0).applyMatrix4(panel.object.matrixWorld));
          return place ? [[site.id, place] as const] : [];
        }),
    );
  return { corners, ports: places('port'), controls: places('control') };
}

/** A box of a few pixels around one point. Null if it is out of sight. */
export function pointBox(
  point: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  view: View,
  reachPx: number,
): ScreenBox | null {
  const box = boxAround([point], camera, view);
  if (!box || box.left < 0 || box.left > view.width || box.top < 0 || box.top > view.height) return null;
  return { left: box.left - reachPx, right: box.right + reachPx, top: box.top - reachPx, bottom: box.bottom + reachPx };
}
