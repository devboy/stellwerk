import { useMemo } from 'react';
import type { Workbench } from '../../workbench/api';
import type { RackMark, Shown } from '../../model/marks';
import { countEverywhere, stepWords } from '../../model/cableCount';
import { NOTHING_PATCHED } from '../../model/patched';
import { indexProject } from '../../model/projectIndex';
import type { Project } from '../../generated/contracts';
import { rackDuring } from '../model/rackDuring';
import { clearPatch } from '../model/savedPatch';
import { patchSteps, rebuildSteps, type Step } from '../model/steps';
import { useVersionProject } from '../store/useVersionProject';
import type { Planner } from '../usePlanner';
import type { Pair } from './useCompareSheet';

const MARKS: Record<Step['kind'], RackMark['kind']> = {
  unplug: 'removed',
  'take-out': 'removed',
  'put-in': 'added',
  turn: 'moved',
  reface: 'moved',
  plug: 'added',
};

/** The rack as it is at this step. When rebuilding, the place where it happens is marked. */
function stepPicture({ kind, cableId, instanceIds, title }: Step, project: Project, marked: boolean): Shown {
  if (!marked) return { project, name: title, marks: [] };

  const mark = MARKS[kind],
    { definitionOf } = indexProject(project),
    hpOf = (id: string) => definitionOf(id)?.hp ?? 1;
  const places = project.case.placements.filter(({ instanceId }) => instanceIds.includes(instanceId));
  return {
    project,
    name: title,
    marks: cableId
      ? [{ kind: mark, cableId }]
      : places.map(({ instanceId, rowId, xHp }) => ({ kind: mark, rowId, xHp, hp: hpOf(instanceId), label: '' })),
  };
}

/**
 * The steps of a patch, or of the way from one version to another, where one is in them, and the rack as it is at that
 * step. `at` is the step gone to; without it, the first that is not done.
 */
export function useGuideSteps(
  workbench: Workbench,
  planner: Planner | null,
  isOpen: boolean,
  pair: Pair | null,
  at: string | null,
  /** The steps ticked off while there is no rack whose list could keep them. */ ticked: ReadonlySet<string>,
) {
  const rack = workbench.rack,
    open = planner?.open && rack ? { id: planner.open.id, project: rack.project } : null;
  const before = useVersionProject(isOpen && pair ? pair.before : null, open),
    after = useVersionProject(isOpen && pair ? pair.after : null, open);
  const project = (isOpen && rack?.project) || null,
    wiring = isOpen ? workbench.wiring : null;
  const steps = useMemo(
    () =>
      pair
        ? before.project && after.project
          ? rebuildSteps(before.project, after.project)
          : null
        : wiring
          ? patchSteps(wiring.project, wiring.rackOf)
          : null,
    [pair, before.project, after.project, wiring],
  );
  /** The version that keeps what is done. */
  const subject = pair?.after ?? planner?.open?.id ?? null,
    kept = useMemo(
      () => new Set(planner?.workspace.versions.find(({ id }) => id === subject)?.guideDone),
      [planner?.workspace, subject],
    ),
    done = subject === null ? ticked : kept;
  const step = steps?.find(({ key }) => key === at) ?? steps?.find(({ key }) => !done.has(key)) ?? steps?.[0],
    index = step ? steps!.indexOf(step) : -1;

  const start = useMemo(
      () => (pair ? before.project : project && clearPatch(project)),
      [pair, before.project, project],
    ),
    goal = pair ? after.project : project;
  /** What the steps of a patch count; those of a rebuild are not all cables. */
  const count = useMemo(
    () =>
      !pair && steps
        ? countEverywhere(
            rack?.project ?? NOTHING_PATCHED,
            rack?.around.cables ?? workbench.desk?.cables ?? [],
            new Set(steps.flatMap(({ cableId }) => cableId ?? [])),
          )
        : null,
    [pair, steps, rack?.project, rack?.around, workbench.desk],
  );
  const shown = useMemo(
    () =>
      steps && step && start && goal
        ? {
            ...stepPicture(step, rackDuring(start, goal, steps, done, step), !!pair),
            told: count ? stepWords(index, steps.length, count) : undefined,
          }
        : null,
    [pair, steps, step, done, start, goal, count],
  );
  return { steps, step, index, done, subject, shown, count, problem: before.problem ?? after.problem };
}
export type GuideSteps = ReturnType<typeof useGuideSteps>;
