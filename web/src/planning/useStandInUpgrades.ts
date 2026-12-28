import { useEffect, useRef } from 'react';
import { backend } from '../backend';
import { counted } from '../model/counted';
import type { Workbench } from '../workbench/api';
import { awaitsModules, upgraded } from './model/standIns';
import type { Planner } from './usePlanner';

/** Looks once per rack, when it is opened, whether the library has its plain panels by now. */
export function useStandInUpgrades(workbench: Workbench, planner: Planner | null) {
  const latest = useRef(workbench);
  latest.current = workbench;
  const looked = useRef(new Set<string>());
  const id = workbench.rack?.id,
    rack = workbench.rack?.document?.rack,
    project = workbench.rack?.project;
  const due = !!planner && !planner.locked && workbench.canChange && !!project && awaitsModules(project);
  useEffect(() => {
    if (!due || id === undefined || looked.current.has(id)) return;
    looked.current.add(id);
    void (async () => {
      const { upgrades } = await backend().standInUpgrades({ rack });
      const at = latest.current.rack;
      if (!upgrades.length || at?.id !== id) return;
      const ids = new Set(upgrades.map(upgrade => upgrade.standInId)),
        count = at.project.instances.filter(({ definitionId }) => ids.has(definitionId)).length;
      const words = counted(count, 'module');
      const changed = await at.change(project => upgraded(project, upgrades), undefined, {
        title: `Gave ${words} the real look`,
      });
      if (changed)
        latest.current.notify({ text: `${words} ${count === 1 ? 'now has its' : 'now have their'} real look` });
    })().catch(cause => console.error(cause));
  }, [due, id]);
}
