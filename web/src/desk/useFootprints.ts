import { useEffect, useMemo, useState } from 'react';
import type { Project } from '../generated/contracts.ts';
import { sizeOf, type Size } from '../model/desk/outline.ts';

type Measure = typeof import('../rack3d/caseFootprint.ts').caseFootprint;

/** What the cases of these racks take of the desk. Measuring builds them, so that is only loaded once it is asked. */
export function useFootprints(racks: ReadonlyMap<string, Project>): ReadonlyMap<string, Size> {
  const [measure, setMeasure] = useState<{ of: Measure } | null>(null);
  const wanted = racks.size > 0;
  useEffect(() => {
    if (wanted) void import('../rack3d/caseFootprint.ts').then(module => setMeasure({ of: module.caseFootprint }));
  }, [wanted]);
  return useMemo(
    () => new Map(measure ? [...racks].map(([id, project]) => [id, sizeOf(measure.of(project))] as const) : []),
    [measure, racks],
  );
}
