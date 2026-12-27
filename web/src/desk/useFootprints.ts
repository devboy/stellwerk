import { useEffect, useMemo, useState } from 'react';
import type { Project } from '../generated/contracts.ts';
import { loadPart } from '../release/parts.ts';
import { middleOf, sizeOf, type Footprint } from '../model/desk/outline.ts';

type Measure = typeof import('../rack3d/caseFootprint.ts').rackFootprint;

/** What these racks take of the desk. Measuring builds their cases, so that is only loaded once it is asked. */
export function useFootprints(racks: ReadonlyMap<string, Project>): ReadonlyMap<string, Footprint> {
  const [measure, setMeasure] = useState<{ of: Measure } | null>(null);
  const wanted = racks.size > 0;
  useEffect(() => {
    if (wanted)
      void loadPart(() => import('../rack3d/caseFootprint.ts')).then(
        module => module && setMeasure({ of: module.rackFootprint }),
      );
  }, [wanted]);
  return useMemo(
    () =>
      new Map(
        measure
          ? [...racks].map(([id, project]) => {
              const own = measure.of(project),
                middle = middleOf(own.case);
              const beside = own.beside && {
                minX: own.beside.minX - middle.x,
                maxX: own.beside.maxX - middle.x,
                minZ: own.beside.minZ - middle.z,
                maxZ: own.beside.maxZ - middle.z,
              };
              return [id, { size: sizeOf(own.case), beside }] as const;
            })
          : [],
      ),
    [measure, racks],
  );
}
