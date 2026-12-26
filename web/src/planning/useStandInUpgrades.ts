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
  const rack = workbench.document?.rack;
  const due = !!planner && !planner.locked && workbench.canChange && awaitsModules(workbench.project);
  useEffect(() => {
    if (!due || looked.current.has(rack ?? '')) return;
    looked.current.add(rack ?? '');
    void (async () => {
      const { upgrades } = await backend().standInUpgrades({ rack });
      if (!upgrades.length || latest.current.document?.rack !== rack) return;
      const ids = new Set(upgrades.map(upgrade => upgrade.standInId)),
        count = latest.current.project.instances.filter(({ definitionId }) => ids.has(definitionId)).length;
      const words = counted(count, 'module');
      const changed = await latest.current.change(project => upgraded(project, upgrades), undefined, {
        title: `Gave ${words} the real look`,
      });
      if (changed)
        latest.current.notify({ text: `${words} ${count === 1 ? 'now has its' : 'now have their'} real look` });
    })().catch(cause => console.error(cause));
  }, [due, rack]);
}
