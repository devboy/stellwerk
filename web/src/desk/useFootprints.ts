import { useEffect, useMemo, useState } from 'react';
import type { Project } from '../generated/contracts.ts';
import { loadPart } from '../loading/parts.ts';
import { sizeOf } from '../model/desk/outline.ts';
import type { Measured } from './layout.ts';

type Measure = typeof import('../rack3d/caseFootprint.ts').rackFootprint;

/** What these racks take of the desk. Measuring builds their cases, so that is only loaded once it is asked. */
export function useFootprints(racks: ReadonlyMap<string, Project>): ReadonlyMap<string, Measured> {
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
              const own = measure.of(project);
              return [id, { size: sizeOf(own.case), beside: [], loose: own.loose, hangs: own.hangs }] as const;
            })
          : [],
      ),
    [measure, racks],
  );
}
