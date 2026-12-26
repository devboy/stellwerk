import * as THREE from 'three';
import type { ScreenBox, ScreenPoint, JacksToKeepClear } from '../../overlays/placement.ts';
import type { CableAnchor } from '../cableRoute.ts';
import { pointBox, type RowSurface } from '../highlights.ts';
import type { PickPanel } from '../picker.ts';

/** Where things of the rack are, in the world and in the picture. */

export type Viewport = { width: number; height: number };

export const viewportOf = (host: HTMLElement): Viewport => ({ width: host.clientWidth, height: host.clientHeight });

export const panelCorners = ({ object, width, height }: PickPanel) =>
  [
    [0, 0],
    [width, 0],
    [0, -height],
    [width, -height],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(object.matrixWorld));

/** What of the picture a box of the world takes, or null while none of it can be seen. */
export function boxInPicture(
  { min, max }: THREE.Box3,
  camera: THREE.PerspectiveCamera,
  view: Viewport,
): ScreenBox | null {
  const corners = [min.x, max.x].flatMap(x =>
    [min.y, max.y].flatMap(y =>
      [min.z, max.z].flatMap(z => pointBox(new THREE.Vector3(x, y, z), camera, view, 0) ?? []),
    ),
  );
  return corners.length
    ? {
        left: Math.min(...corners.map(({ left }) => left)),
        right: Math.max(...corners.map(({ right }) => right)),
        top: Math.min(...corners.map(({ top }) => top)),
        bottom: Math.max(...corners.map(({ bottom }) => bottom)),
      }
    : null;
}

export const meanNormal = (panels: readonly PickPanel[]) =>
  panels
    .reduce(
      (sum, { object }) => sum.add(new THREE.Vector3(0, 0, 1).transformDirection(object.matrixWorld)),
      new THREE.Vector3(),
    )
    .normalize();

/** The modules that can be moved, face the camera and have their middle in a box on the canvas. */
export function modulesIn(
  panels: Iterable<PickPanel>,
  box: ScreenBox,
  camera: THREE.PerspectiveCamera,
  view: Viewport,
): string[] {
  const facing = new THREE.Vector3(),
    middle = new THREE.Vector3();
  return [...panels].flatMap(panel => {
    middle.set(panel.width / 2, -panel.height / 2, 0).applyMatrix4(panel.object.matrixWorld);
    const towards =
      facing.set(0, 0, 1).transformDirection(panel.object.matrixWorld).dot(camera.position.clone().sub(middle)) > 0;
    const at = panel.movable && towards && pointBox(middle, camera, view, 0);
    return at && at.left >= box.left && at.left <= box.right && at.top >= box.top && at.top <= box.bottom
      ? [panel.instanceId]
      : [];
  });
}

/** Where the jacks with these keys are in the picture, and where all others are. */
export function jacksInView(
  anchors: ReadonlyMap<string, CableAnchor>,
  ownKeys: readonly string[],
  camera: THREE.PerspectiveCamera,
  view: Viewport,
): JacksToKeepClear {
  const own: ScreenPoint[] = [],
    others: ScreenPoint[] = [];
  for (const [key, { position }] of anchors) {
    const at = pointBox(position, camera, view, 0);
    if (at) (ownKeys.includes(key) ? own : others).push(at);
  }
  return { own, others };
}

/** The corners of a row, clockwise from the top left, in the pixels of the canvas. Null if one is out of sight. */
export function rowInPicture(
  surface: NonNullable<ReturnType<RowSurface>>,
  widthMm: number,
  camera: THREE.PerspectiveCamera,
  view: Viewport,
): ScreenPoint[] | null {
  const corners = [
    [0, 0],
    [widthMm, 0],
    [widthMm, -surface.height],
    [0, -surface.height],
  ].map(([x, y]) =>
    pointBox(
      new THREE.Vector3(surface.left + x!, surface.top + y!, 0).applyMatrix4(surface.host.matrixWorld),
      camera,
      view,
      0,
    ),
  );
  return corners.every(corner => corner !== null) ? corners : null;
}

/** How wide something that fills this box of space is in the picture, or null while part of it is out of sight. */
export function widthInPicture(
  { min, max }: THREE.Box3,
  camera: THREE.PerspectiveCamera,
  view: Viewport,
): number | null {
  const corners = [min, max].flatMap(({ x, z }) =>
    [min.y, max.y].map(y => pointBox(new THREE.Vector3(x, y, z), camera, view, 0)),
  );
  if (!corners.every(corner => corner !== null)) return null;
  return Math.max(...corners.map(({ left }) => left)) - Math.min(...corners.map(({ left }) => left));
}
