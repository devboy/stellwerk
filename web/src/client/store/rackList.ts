/**
 * The list of racks, versions and patches, held once for everybody. Changes run one after another, each on top of the
 * latest list.
 */
import { isKind } from '../../backend/errors.ts';
import type {
  Backend,
  FileOpening,
  PlanningState,
  PlanningWorkspace,
  RackVersion,
  VersionCopy,
} from '../../generated/contracts.ts';
import { messageOf } from '../../loading/parts.ts';
import { deletedOnes, deleteVersions, restoreVersions } from '../../planning/model/workspace.ts';
import { learnRackNames } from '../rackNames.ts';
import type { Reading } from './held.ts';
import { createHolder } from './holder.ts';

export type ListChange = (workspace: PlanningWorkspace) => PlanningWorkspace;

export type ListOperations = Pick<
  Backend,
  'loadPlanning' | 'savePlanning' | 'addVersion' | 'restorePlanning' | 'openRackFile'
>;

/** Calls `look` whenever the stored list may have changed, until the returned function is called. */
export type ListNews = (look: () => void) => () => void;

export type RackList = Reading<PlanningWorkspace> & {
  refresh(): Promise<void>;
  /** Brings back the last good list. */
  restore(): Promise<void>;
  /** Saves one change of the list. Rejects if it could not be saved. */
  change(change: ListChange): Promise<PlanningWorkspace>;
  /** Saves one more rack and gives it back as listed. */
  add(request: Omit<VersionCopy, 'revision'>): Promise<RackVersion>;
  /** Adds the rack of a file and gives it back as listed. */
  open(request: Omit<FileOpening, 'revision'>): Promise<RackVersion>;
  /** The racks the stored list has as deleted, read now. Rejects if it cannot be read. */
  deletedRacks(): Promise<ReadonlySet<string>>;
  /** Deletes these racks, or takes that back. Rejects if it could not be saved. */
  setDeleted(racks: readonly string[], deleted: boolean): Promise<void>;
};

export function createRackList(operations: ListOperations, news: ListNews): RackList {
  let turn: Promise<unknown> = Promise.resolve();
  const { held, subscribe, hold } = createHolder<PlanningWorkspace>(() => {
    const unheard = news(() => void refresh());
    void refresh();
    return unheard;
  });

  /** Every answer with the list goes through here, so that a rename is known everywhere at once. */
  const take = (answer: PlanningState) => {
    const { workspace, revision } = answer;
    learnRackNames(workspace.versions);
    const before = held(),
      value = before.value && before.revision === revision ? before.value : workspace;
    hold({ value, revision, trouble: null });
    return answer;
  };
  const inTurn = <Result>(work: () => Promise<Result>): Promise<Result> => {
    const result = turn.then(work);
    turn = result.catch(() => undefined);
    return result;
  };
  const read = (answer: () => Promise<PlanningState>) =>
    inTurn(async () => {
      try {
        take(await answer());
      } catch (cause) {
        hold({ ...held(), trouble: messageOf(cause) });
      }
    });
  const refresh = () => read(() => operations.loadPlanning());
  /** Every change names what it changes, so it can be made again on a list that someone else has saved meanwhile. */
  const write = (work: (current: PlanningState) => Promise<PlanningState>) =>
    inTurn(async () => {
      const { value, revision } = held();
      const current = value ? { workspace: value, revision } : take(await operations.loadPlanning());
      try {
        return take(await work(current));
      } catch (cause) {
        const now = take(await operations.loadPlanning());
        if (isKind(cause, 'conflict')) return take(await work(now));
        throw cause;
      }
    });
  /** The rack an operation has added is the last in the list. */
  const added = async (work: (revision: string) => Promise<PlanningState>) =>
    (await write(({ revision }) => work(revision))).workspace.versions.at(-1)!;
  const change = async (made: ListChange) =>
    (
      await write(current => {
        const workspace = made(current.workspace);
        return workspace === current.workspace
          ? Promise.resolve(current)
          : operations.savePlanning({ workspace, revision: current.revision });
      })
    ).workspace;

  return {
    held,
    subscribe,
    refresh,
    restore: () => read(() => operations.restorePlanning()),
    change,
    add: request => added(revision => operations.addVersion({ ...request, revision })),
    open: request => added(revision => operations.openRackFile({ ...request, revision })),
    deletedRacks: async () => {
      const { workspace } = await inTurn(async () => take(await operations.loadPlanning()));
      return new Set(deletedOnes(workspace).versions.map(({ id }) => id));
    },
    setDeleted: async (racks, deleted) =>
      void (await change(workspace => (deleted ? deleteVersions : restoreVersions)(workspace, racks))),
  };
}
