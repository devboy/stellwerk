import { useEffect, useMemo, useState } from 'react';
import type { Project } from '../generated/contracts.ts';
import { loadPart } from '../loading/parts.ts';
import { sizeOf } from '../model/desk/outline.ts';
import type { Measured } from '../model/desk/layout.ts';

type Measure = typeof import('../rack3d/caseFootprint.ts').rackFootprint;

/** Measuring builds the cases, so it is only loaded once it is asked. */
const loadMeasure = () => loadPart(() => import('../rack3d/caseFootprint.ts'));

const measured = (measure: Measure, racks: ReadonlyMap<string, Project>): ReadonlyMap<string, Measured> =>
  new Map(
    [...racks].map(([id, project]) => {
      const own = measure(project);
      return [id, { size: sizeOf(own.case), beside: [], loose: own.loose, hangs: own.hangs }] as const;
    }),
  );

export async function footprintsOf(racks: ReadonlyMap<string, Project>): Promise<ReadonlyMap<string, Measured>> {
  const module = await loadMeasure();
  return module ? measured(module.rackFootprint, racks) : new Map();
}

/** What these racks take of the desk; nothing until they are measured. */
export function useFootprints(racks: ReadonlyMap<string, Project>): ReadonlyMap<string, Measured> {
  const [measure, setMeasure] = useState<{ of: Measure } | null>(null);
  const wanted = racks.size > 0;
  useEffect(() => {
    if (wanted) void loadMeasure().then(module => module && setMeasure({ of: module.rackFootprint }));
  }, [wanted]);
  return useMemo(() => (measure ? measured(measure.of, racks) : new Map()), [measure, racks]);
}
