import * as THREE from 'three';
import { turnedBy } from '../hardware/controlFootprint.ts';
import { outlineContains, type AnchorOutlines } from '../hardware/controlOutline.ts';
import {
  JACK_RING_MM,
  ringRadiusMm,
  PANEL_FRONT_Z,
  PANEL_SURFACE_Z,
  type Bulk,
  type PanelSite,
  type SiteVolume,
} from './hardwareParts.ts';
import type { RayBlocker } from './rayBlockers.ts';

/** A flat front with jacks and controls: a module, or a face of gear. */
export type PickPanel = {
  instanceId: string;
  /** Panel space of this object: origin at the top-left corner, artwork facing +Z. */
  object: THREE.Object3D;
  width: number;
  height: number;
  sites: readonly PanelSite[];
  outlines: AnchorOutlines;
  bulks?: readonly Bulk[];
  /** Whether the front is there at a place on it, where something may have taken a piece of it away. */
  covers?(x: number, y: number): boolean;
  movable: boolean;
};
/** `open` says that the panel has a gap there, through which one sees what lies behind. */
export type SurfaceHit = { panel: PickPanel; distance: number; point: THREE.Vector3; localX: number; open: boolean };
/** `exact` says that the pointer is on the part or inside its outline, not just close by. */
export type SiteHit = { panel: PickPanel; site: PanelSite; distance: number; exact: boolean };
export type PickResult = { surface: SurfaceHit | null; site: SiteHit | null };

/** Surfaces this close in front of a target still count as the same surface. */
const DEPTH_TOLERANCE_MM = 0.75;
/** This part of the slop around a wanted jack also beats a knob that stands in front of it. */
const BEATS_A_KNOB = 0.4;

type LocalRay = { origin: THREE.Vector3; direction: THREE.Vector3 };

type Place = Pick<PanelSite, 'x' | 'y' | 'base'>;

function roundVolumeDistance({ origin: o, direction: d }: LocalRay, { x, y, base }: Place, volume: SiteVolume): number {
  const radius = volume.width / 2,
    top = base + volume.depth;
  const ox = o.x - x,
    oy = o.y - y;
  const toTop = (top - o.z) / d.z;
  if (toTop > 0 && Math.hypot(ox + d.x * toTop, oy + d.y * toTop) <= radius) return toTop;
  const a = d.x * d.x + d.y * d.y;
  if (a < 1e-12) return Infinity;
  const b = ox * d.x + oy * d.y,
    discriminant = b * b - a * (ox * ox + oy * oy - radius * radius);
  if (discriminant < 0) return Infinity;
  const t = (-b - Math.sqrt(discriminant)) / a,
    z = o.z + d.z * t;
  return t > 0 && z >= base && z <= top ? t : Infinity;
}

function boxVolumeDistance({ origin: o, direction: d }: LocalRay, { x, y, base }: Place, volume: SiteVolume): number {
  let near = 0,
    far = Infinity;
  // The ray as the box sees it. Panel space has Y up, so the turn goes the other way round.
  const angle = volume.shape === 'box' ? volume.angleDeg : 0;
  const [ox, oy] = turnedBy(-angle, o.x - x, o.y - y),
    [dx, dy] = turnedBy(-angle, d.x, d.y);
  for (const [origin, direction, low, high] of [
    [ox, dx, -volume.width / 2, volume.width / 2],
    [oy, dy, -volume.height / 2, volume.height / 2],
    [o.z, d.z, base, base + volume.depth],
  ] as const) {
    if (Math.abs(direction) < 1e-12) {
      if (origin < low || origin > high) return Infinity;
      continue;
    }
    const first = (low - origin) / direction,
      second = (high - origin) / direction;
    near = Math.max(near, Math.min(first, second));
    far = Math.min(far, Math.max(first, second));
  }
  if (!(near <= far && near > 0)) return Infinity;
  // Rounded corners are judged where the ray comes in; what it misses here the outline on the panel still takes.
  if (volume.shape === 'box' && volume.cornerMm !== undefined) {
    const face = {
      shape: 'rect',
      halfWidthMm: volume.width / 2,
      halfHeightMm: volume.height / 2,
      cornerMm: volume.cornerMm,
      angleDeg: 0,
    } as const;
    if (!outlineContains(face, ox + dx * near, oy + dy * near)) return Infinity;
  }
  return near;
}

const volumeDistance = (ray: LocalRay, place: Place, volume: SiteVolume) =>
  (volume.shape === 'round' ? roundVolumeDistance : boxVolumeDistance)(ray, place, volume);

/** Whether the ray meets the ground inside the outline drawn around a part. */
function takes({ outlines }: PickPanel, { kind, id, base }: PanelSite, { origin: o, direction: d }: LocalRay): boolean {
  const own = outlines[kind === 'port' ? 'ports' : 'controls'].get(id);
  if (!own) return false;
  const t = (base - o.z) / d.z,
    x = o.x + d.x * t - own.xMm,
    y = o.y + d.y * t + own.yMm;
  // Panel space has Y up, outlines measure downwards.
  return outlineContains(own.highlight, x, -y);
}

const siteKey = (instanceId: string, site: PanelSite) => `${site.kind}:${instanceId}:${site.id}`;

/**
 * Resolves pointer rays against the rack analytically: one plane per panel, then the hardware of the few panels the
 * ray comes near. No triangle is ever tested.
 */
export type Picker = {
  setPanels(panels: readonly PickPanel[]): void;
  setBlockers(blockers: readonly RayBlocker[]): void;
  /** Re-reads panel transforms. World matrices must be current. */
  refreshTransforms(): void;
  /**
   * `reach` is the pointer's slop: how far a ray may pass from a site, per millimetre of distance. Where only jacks are
   * wanted, a control counts just when the pointer is right on it and clearly off any jack.
   */
  pick(ray: THREE.Ray, reach: number, wanted?: 'all' | 'jacks'): PickResult;
  /**
   * The jack whose ring the ray goes through, and the nearest one where rings overlap. Plugs, nuts and knobs standing in
   * front don't count; a panel or the case does.
   */
  ring(ray: THREE.Ray): SiteHit | null;
  /** Where a ray first comes this close to a panel or to a part that stands out of one. */
  approach(ray: THREE.Ray, gap: { panel: number; part: number }): { panel: PickPanel; distance: number } | null;
  surfaces(ray: THREE.Ray): SurfaceHit[];
  blockerDistance(ray: THREE.Ray): number;
};

export function createPicker(): Picker {
  /** `tallest` is how far the highest part stands out of the panel, `deepest` how far below it the lowest ground lies. */
  let entries: { panel: PickPanel; inverse: THREE.Matrix4; tallest: number; deepest: number }[] = [];
  let blockers: readonly RayBlocker[] = [];
  const local: LocalRay = { origin: new THREE.Vector3(), direction: new THREE.Vector3() };
  /** How long a millimetre of the panel the ray is in now is in the world. */
  let unit = 1;

  /** Moves the ray into panel space; false when the panel faces away from it. */
  const enter = (ray: THREE.Ray, inverse: THREE.Matrix4) => {
    local.origin.copy(ray.origin).applyMatrix4(inverse);
    local.direction.copy(ray.direction).transformDirection(inverse);
    unit = 1 / Math.hypot(inverse.elements[8]!, inverse.elements[9]!, inverse.elements[10]!);
    return local.origin.z > PANEL_SURFACE_Z && local.direction.z < -1e-6;
  };
  const surfaceDistance = ({ width, height }: PickPanel) => {
    const t = (PANEL_SURFACE_Z - local.origin.z) / local.direction.z;
    const x = local.origin.x + local.direction.x * t,
      y = local.origin.y + local.direction.y * t;
    return x >= 0 && x <= width && y <= 0 && y >= -height ? t : Infinity;
  };
  /** Whether the ray passes within `margin` of the space the panel and its hardware occupy. */
  const comesNear = ({ panel: { width, height }, tallest, deepest }: (typeof entries)[number], margin: number) => {
    const { origin: o, direction: d } = local;
    const enterAt = (PANEL_FRONT_Z + tallest + margin - o.z) / d.z,
      leaveAt = (PANEL_SURFACE_Z - deepest - o.z) / d.z;
    const x0 = o.x + d.x * enterAt,
      x1 = o.x + d.x * leaveAt,
      y0 = o.y + d.y * enterAt,
      y1 = o.y + d.y * leaveAt;
    return (
      Math.max(x0, x1) >= -margin &&
      Math.min(x0, x1) <= width + margin &&
      Math.min(y0, y1) <= margin &&
      Math.max(y0, y1) >= -height - margin
    );
  };

  /** What stands in the way of a ray, and whether something on a panel lies behind it. */
  const behind = (ray: THREE.Ray) => {
    const surfaces = picker.surfaces(ray),
      solid = picker.blockerDistance(ray);
    const hidden = (panel: PickPanel, distance: number) =>
      solid < distance - DEPTH_TOLERANCE_MM ||
      surfaces.some(
        surface => !surface.open && surface.panel !== panel && surface.distance < distance - DEPTH_TOLERANCE_MM,
      );
    return { surfaces, solid, hidden };
  };

  const picker: Picker = {
    setPanels(panels) {
      entries = panels.map(panel => {
        const parts = [...panel.sites, ...(panel.bulks ?? [])];
        return {
          panel,
          inverse: new THREE.Matrix4(),
          tallest: Math.max(0, ...parts.map(({ base, volume }) => base - PANEL_FRONT_Z + (volume?.depth ?? 0))),
          deepest: Math.max(0, ...parts.map(({ base }) => PANEL_FRONT_Z - base)),
        };
      });
      picker.refreshTransforms();
    },
    setBlockers(next) {
      blockers = next;
    },
    refreshTransforms() {
      for (const { panel, inverse } of entries) inverse.copy(panel.object.matrixWorld).invert();
    },
    blockerDistance: ray => blockers.reduce((nearest, blocker) => Math.min(nearest, blocker(ray)), Infinity),
    surfaces(ray) {
      const hits: SurfaceHit[] = [];
      for (const { panel, inverse } of entries) {
        if (!enter(ray, inverse)) continue;
        const along = surfaceDistance(panel),
          distance = along * unit;
        if (along < Infinity) {
          const localX = local.origin.x + local.direction.x * along,
            localY = local.origin.y + local.direction.y * along;
          hits.push({
            panel,
            distance,
            point: ray.at(distance, new THREE.Vector3()),
            localX,
            open: panel.covers?.(localX, localY) === false,
          });
        }
      }
      return hits.sort((a, b) => a.distance - b.distance);
    },
    approach(ray, gap) {
      let first: { panel: PickPanel; distance: number } | null = null;
      const meet = (panel: PickPanel, distance: number) => {
        if (distance < (first?.distance ?? Infinity)) first = { panel, distance };
      };
      for (const entry of entries) {
        const { panel, inverse } = entry;
        if (!enter(ray, inverse) || !comesNear(entry, gap.part)) continue;
        const { origin: o, direction: d } = local,
          t = (PANEL_FRONT_Z + gap.panel - o.z) / d.z,
          x = o.x + d.x * t,
          y = o.y + d.y * t;
        if (t > 0 && x >= 0 && x <= panel.width && y <= 0 && y >= -panel.height) meet(panel, t * unit);
        for (const part of [...panel.sites, ...(panel.bulks ?? [])]) {
          const { volume } = part;
          if (!volume) continue;
          const around = {
            ...volume,
            width: volume.width + gap.part * 2,
            height: volume.height + gap.part * 2,
            depth: volume.depth + gap.part,
          };
          meet(panel, volumeDistance(local, part, around) * unit);
        }
      }
      return first;
    },
    ring(ray) {
      const { hidden } = behind(ray);
      let nearest: SiteHit | null = null,
        least = Infinity;
      for (const entry of entries) {
        const { panel, inverse } = entry;
        if (!enter(ray, inverse) || !comesNear(entry, JACK_RING_MM)) continue;
        const { origin: o, direction: d } = local;
        for (const site of panel.sites) {
          if (site.kind !== 'port') continue;
          const along = (site.seat - o.z) / d.z,
            away = Math.hypot(o.x + d.x * along - site.x, o.y + d.y * along - site.y) * unit;
          if (away > ringRadiusMm(site.socket) * unit || away >= least || hidden(panel, along * unit)) continue;
          least = away;
          nearest = { panel, site, distance: along * unit, exact: true };
        }
      }
      return nearest;
    },
    pick(ray, reach, wanted = 'all') {
      const { surfaces, solid, hidden } = behind(ray);

      let direct: SiteHit | null = null,
        outlined: SiteHit | null = null;
      let near: (SiteHit & { offset: number; key: string }) | null = null;
      for (const entry of entries) {
        const { panel, inverse } = entry;
        if (!enter(ray, inverse)) continue;
        const margin = Math.max(1.3, reach * Math.abs(local.origin.z / local.direction.z));
        if (!comesNear(entry, margin)) continue;
        for (const site of panel.sites) {
          if (site.volume) {
            const distance = volumeDistance(local, site, site.volume) * unit;
            if (distance < (direct?.distance ?? Infinity) && !hidden(panel, distance))
              direct = { panel, site, distance, exact: true };
          }
          if (wanted === 'jacks' ? site.kind !== 'port' || direct?.site.kind === 'port' : direct) continue;
          if (!outlined && takes(panel, site, local)) {
            const distance = ((site.base - local.origin.z) / local.direction.z) * unit;
            if (!hidden(panel, distance)) {
              outlined = { panel, site, distance, exact: true };
              continue;
            }
          }
          const dx = site.x - local.origin.x,
            dy = site.y - local.origin.y,
            dz = site.base - local.origin.z;
          const along = dx * local.direction.x + dy * local.direction.y + dz * local.direction.z;
          if (along <= 0) continue;
          const offset = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along)) * unit,
            distance = along * unit;
          if (offset > Math.max(1.3 * unit, reach * distance) || hidden(panel, distance)) continue;
          const key = siteKey(panel.instanceId, site);
          const closer =
            !near ||
            offset < near.offset - 1e-3 ||
            (Math.abs(offset - near.offset) <= 1e-3 &&
              (distance < near.distance - 1e-3 || (Math.abs(distance - near.distance) <= 1e-3 && key < near.key)));
          if (closer) near = { panel, site, distance, exact: false, offset, key };
        }
      }
      const front = surfaces[0];
      if (
        wanted === 'jacks' &&
        direct?.site.kind === 'control' &&
        (outlined || (near && near.offset <= Math.max(1.3, reach * near.distance) * BEATS_A_KNOB))
      )
        direct = null;
      return {
        surface: front && !(solid < front.distance - DEPTH_TOLERANCE_MM) ? front : null,
        site: direct ?? outlined ?? near,
      };
    },
  };
  return picker;
}
