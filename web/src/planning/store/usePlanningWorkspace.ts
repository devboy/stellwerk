import { useMemo } from 'react';
import { pageRackList } from '../../client/store/pageRackList';
import type { ListChange } from '../../client/store/rackList';
import { useKept } from '../../client/store/useKept';
import type { Case, Choice, FileOpening, PlanningWorkspace, RackVersion } from '../../generated/contracts';

export type PlanningStore = {
  /** Null until it is loaded, or if it cannot be. */
  workspace: PlanningWorkspace | null;
  /** Why there are no versions and patches, or null. */
  problem: string | null;
  /** Saves one change of the list. Rejects if it could not be saved. */
  change(change: ListChange): Promise<PlanningWorkspace>;
  /** Saves a copy of a version and gives back the id of the new one. */
  copy(fromId: string, name: string): Promise<string>;
  /** Saves a new, empty rack and gives back its id. */
  empty(fromId: string, name: string, inCase: Case): Promise<string>;
  /** Saves the rack of a ModularGrid file and gives back its id. */
  imported(fromId: string, name: string, inCase: Case, csv: string, choices: Record<string, Choice>): Promise<string>;
  /** Saves the rack of a share link and gives back its id. */
  /** `member` names the rack of the link of a desk. */
  adopt(link: string, name: string, member?: string): Promise<string>;
  /** Saves the rack of a project file and gives it back as listed. */
  addFile(yaml: string): Promise<RackVersion>;
  /** Adds the rack of a file, on its own or as a variation of the target, and gives it back as listed. */
  receive(file: File, as: FileOpening['as'], target: string, member?: string): Promise<RackVersion>;
  refresh(): Promise<void>;
  /** Brings back the last good list. */
  restore(): Promise<void>;
};

const OPERATIONS: Omit<PlanningStore, 'workspace' | 'problem'> = {
  change: pageRackList.change,
  copy: async (fromId, name) => (await pageRackList.add({ fromId, name })).id,
  empty: async (fromId, name, inCase) => (await pageRackList.add({ fromId, name, empty: true, case: inCase })).id,
  imported: async (fromId, name, inCase, csv, choices) =>
    (await pageRackList.add({ fromId, name, case: inCase, csv, choices })).id,
  adopt: async (link, name, member = '') => (await pageRackList.add({ fromId: '', link, member, name })).id,
  addFile: yaml => pageRackList.add({ fromId: '', name: '', yaml }),
  receive: (file, as, target, member = '') => pageRackList.open({ file, as, target, member }),
  refresh: pageRackList.refresh,
  restore: pageRackList.restore,
};

/** The list of versions and patches as it is stored, and what the planner does with it. */
export function usePlanningWorkspace(): PlanningStore {
  const workspace = useKept(pageRackList, held => held.value),
    problem = useKept(pageRackList, held => held.trouble);
  return useMemo(() => ({ workspace, problem, ...OPERATIONS }), [workspace, problem]);
}
