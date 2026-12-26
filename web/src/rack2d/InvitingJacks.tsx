import { memo, useMemo } from 'react';
import type { Project } from '../generated/contracts';
import { invites, type CableInHand } from '../model/cableInHand';
import { getSceneModules } from '../model/projectIndex';
import type { Bounds } from './camera';
import { jackFinder } from './plugs';

const RING_MM = 5;

/** Quiet rings around the jacks the cable in hand would usually go into. */
export const InvitingJacks = memo(function InvitingJacks({
  project,
  modules,
  hand,
  within,
}: {
  project: Project;
  modules: ReadonlyMap<string, Bounds>;
  hand: CableInHand;
  /** Only what stands here can be patched; null for everything. */ within: ReadonlyMap<string, Bounds> | null;
}) {
  const rings = useMemo(() => {
    const find = jackFinder(project, modules);
    return getSceneModules(project)
      .filter(({ instance }) => !within || within.has(instance.id))
      .flatMap(({ instance, definition }) =>
        definition.ports.flatMap(({ id }) => {
          const jack = { instanceId: instance.id, portId: id },
            place = invites(project, hand, jack) && find(jack);
          if (!place) return [];
          const { at, scale } = place,
            radius = RING_MM * scale;
          return `M${at.x - radius} ${at.y}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0`;
        }),
      )
      .join('');
  }, [project, modules, hand, within]);
  return <path d={rings} className="rack2d-inviting" aria-hidden="true" />;
});
