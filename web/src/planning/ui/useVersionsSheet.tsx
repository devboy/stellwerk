import { useMemo, useState } from 'react';
import type { Action, Workbench } from '../../workbench/api';
import { deletedOnes, RACK_ID } from '../model/workspace';
import type { Planner } from '../usePlanner';
import { useVersionProject } from '../store/useVersionProject';
import { VersionsSheet } from './VersionsSheet';
import { allCables, useRested, useScenery } from './useScenery';

export const VERSIONS = 'planning.versions';
export type Asking = { for: 'idea' | 'copy' | 'name' | 'rebuilt' | 'new'; id: string } | null;

/** All versions of the rack: look at one, open it, try an idea on a copy, and look after them. The rack shows the one that is chosen. */
export function useVersionsSheet(workbench: Workbench, planner: Planner | null, compareWith: (id: string) => void) {
  const [asking, setAsking] = useState<Asking>(null),
    [here, setHere] = useState<string | null>(null),
    [showDeleted, setShowDeleted] = useState(false);
  const isOpen = workbench.sheet === VERSIONS,
    wanted = useRested(here),
    seen = planner?.versions.find(({ id }) => id === wanted && id !== planner.open.id);
  const { project } = useVersionProject(isOpen && seen ? seen.id : null, null);
  const shown = useMemo(
    () => (project && seen ? { project, marks: [], name: seen.name } : null),
    [project, seen?.name],
  );
  useScenery(workbench, isOpen, {
    shown,
    whole: true,
    cables: isOpen ? allCables(shown?.project ?? workbench.project) : null,
    light: { look: 'choose', instanceIds: [] },
  });
  if (!planner) return { actions: [], sheet: null };
  const { open, versions } = planner,
    { openSheet } = workbench,
    deleted = deletedOnes(planner.workspace).versions;
  const chosen = versions.find(({ id }) => id === here) ?? open,
    rack = versions.find(({ id }) => id === RACK_ID)!;
  const ask = (what: NonNullable<Asking>['for'], id = chosen.id) => {
    if (!isOpen) {
      setHere(null);
      openSheet(VERSIONS);
    }
    setAsking({ for: what, id });
  };
  const close = () => {
    setAsking(null);
    openSheet(null);
  };
  const choose = (id: string) =>
    void planner.openVersion(id).then(done => {
      if (done) close();
    });

  const makeCurrent = async (id: string) => {
    if (await planner.needsRebuilding(id).catch(() => false)) ask('rebuilt', id);
    else await planner.makeCurrent(id);
  };

  const during = { during: VERSIONS, group: 'Plan', when: () => !asking } as const;
  const actions: Action[] = [
    {
      id: 'planning.versions',
      title: 'Versions of the rack',
      words: 'plan variants ideas switch open',
      group: 'Plan',
      keys: ['b'],
      run: () => {
        setAsking(null);
        setHere(null);
        setShowDeleted(false);
        openSheet(VERSIONS);
      },
    },
    { id: 'rack.new', title: 'New rack…', words: 'empty case start', group: 'Plan', run: () => ask('new', open.id) },
    {
      id: 'planning.versions.deleted',
      title: 'Bring back a deleted version',
      words: 'restore undelete trash',
      group: 'Plan',
      when: () => deleted.length > 0,
      run: () => {
        setAsking(null);
        setShowDeleted(true);
        openSheet(VERSIONS);
      },
    },
    {
      id: 'planning.idea',
      title: 'Try an idea on a copy of this rack',
      words: 'branch version new variant',
      group: 'Plan',
      keys: ['i'],
      run: () => ask('idea', open.id),
    },
    {
      id: 'planning.copy',
      title: 'Keep a copy of this rack as a version',
      words: 'save as duplicate snapshot',
      group: 'Plan',
      run: () => ask('copy', open.id),
    },
    {
      id: 'planning.versions.idea',
      title: 'Try an idea on a copy of this version',
      keys: ['i'],
      run: () => ask('idea'),
      ...during,
    },
    {
      id: 'planning.versions.copy',
      title: 'Keep a copy of this version',
      keys: ['c'],
      run: () => ask('copy'),
      ...during,
    },
    { id: 'planning.versions.rename', title: 'Rename this version', keys: ['r'], run: () => ask('name'), ...during },
    {
      id: 'planning.versions.compare',
      title: 'Compare with this version',
      keys: ['m'],
      run: () => compareWith(chosen.id),
      ...during,
    },
    {
      id: 'planning.versions.delete',
      title: 'Delete this version',
      keys: ['delete', 'backspace'],
      run: () => void planner.remove(chosen.id),
      ...during,
    },
    ...versions
      .filter(({ id }) => id !== open.id)
      .map((version): Action => ({
        id: `planning.open.${version.id}`,
        title: `Open ${version.name}`,
        words: 'version switch',
        group: 'Plan',
        run: () => void planner.openVersion(version.id),
      })),
    {
      id: 'planning.lock',
      title: planner.locked ? 'Unlock the modules' : 'Lock the modules in place',
      words: 'protect real rack',
      group: 'Plan',
      when: () => planner.locked || open.id === RACK_ID,
      run: () => void planner.setLocked(!planner.locked),
    },
    {
      id: 'planning.use',
      title: `Use this version as ${rack.name}`,
      words: 'make current adopt take over',
      group: 'Plan',
      when: () => open.id !== RACK_ID,
      run: () => void makeCurrent(open.id),
    },
  ];
  return {
    actions,
    sheet: isOpen ? (
      <VersionsSheet
        planner={planner}
        chosen={chosen}
        shown={shown}
        asking={asking}
        showDeleted={showDeleted}
        onShowDeleted={setShowDeleted}
        onAsk={ask}
        onAnswered={() => setAsking(null)}
        onHere={setHere}
        onChoose={choose}
        onMakeCurrent={id => void makeCurrent(id)}
        onCompare={compareWith}
        onClose={close}
        onSheet={openSheet}
      />
    ) : null,
  };
}
