import { memo, useMemo } from 'react';
import type { Patched } from '../model/patched.ts';
import type { Endpoint } from '../generated/contracts';
import { INNER_RING, type JackRing } from '../model/jackRing';
import { getSceneModules } from '../model/projectIndex';
import type { Bounds } from './camera';
import { jackFinder } from './plugs';

const RING_MM = 5,
  PIN_RING_MM = 3.2;
/** An output's ring is broken as in 3D: into this many pieces, which fill this much of the circle. */
const SEGMENTS = 8,
  FILLED = 0.67;

const opacity = ({ strength, stacked, elsewhere }: JackRing) =>
  (strength === 'strong' ? 0.9 : 0.55) * (stacked ? 0.55 : 1) * (elsewhere ? 0.45 : 1);

const dashes = (radius: number) => {
  const piece = (2 * Math.PI * radius) / SEGMENTS;
  return `${piece * FILLED} ${piece * (1 - FILLED)}`;
};

const circle = ({ x, y }: { x: number; y: number }, radius: number) =>
  `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0`;

/**
 * Quiet rings around the jacks the cable in hand can go into: a whole line around an input, a broken one around an
 * output, two whole ones around a jack that goes both ways.
 */
export const InvitingJacks = memo(function InvitingJacks({
  project,
  modules,
  ringOf,
  within,
}: {
  project: Patched;
  modules: ReadonlyMap<string, Bounds>;
  ringOf: (end: Endpoint) => JackRing | null;
  /** Only what stands here can be patched; null for everything. */ within: ReadonlyMap<string, Bounds> | null;
}) {
  const rings = useMemo(() => {
    const find = jackFinder(project, modules),
      alike = new Map<string, { radius: number; ring: JackRing; path: string }>();
    for (const { instance, definition } of getSceneModules(project)) {
      if (within && !within.has(instance.id)) continue;
      for (const { id } of definition.ports) {
        const jack = { instanceId: instance.id, portId: id },
          ring = ringOf(jack),
          place = ring && find(jack);
        if (!ring || !place) continue;
        const { at, scale } = place,
          radius = (place.pin ? PIN_RING_MM : RING_MM) * scale,
          key = `${ring.form} ${opacity(ring)} ${radius}`,
          group = alike.get(key) ?? { radius, ring, path: '' };
        group.path += circle(at, radius) + (ring.form === 'both' ? circle(at, radius * INNER_RING) : '');
        alike.set(key, group);
      }
    }
    return [...alike];
  }, [project, modules, ringOf, within]);
  return rings.map(([key, { radius, ring, path }]) => (
    <path
      key={key}
      d={path}
      className="rack2d-inviting"
      opacity={opacity(ring)}
      strokeDasharray={ring.form === 'out' ? dashes(radius) : undefined}
      aria-hidden="true"
    />
  ));
});
