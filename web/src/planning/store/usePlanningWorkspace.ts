import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isKind } from '../../backend/errors';
import { onSavedElsewhere, onSavedHere } from '../../backend/windows';
import type { Case, Choice, FileOpening, PlanningWorkspace, RackVersion } from '../../generated/contracts';
import {
  copyVersion,
  emptyVersion,
  fileVersion,
  openedFile,
  importedVersion,
  linkedVersion,
  loadWorkspace,
  restoreWorkspace,
  saveWorkspace,
  type Revised,
} from './planningClient';

type Change = (workspace: PlanningWorkspace) => PlanningWorkspace;

export type PlanningStore = {
  /** Null until it is loaded, or if it cannot be. */
  workspace: PlanningWorkspace | null;
  /** Why there are no versions and patches, or null. */
  problem: string | null;
  /** Saves one change of the list. Rejects if it could not be saved. */
  change(change: Change): Promise<PlanningWorkspace>;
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

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The list of versions and patches as it is stored. Changes run one after another, each on top of the latest list. */
export function usePlanningWorkspace(): PlanningStore {
  const [revised, setRevised] = useState<Revised | null>(null),
    [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<Revised | null>(null),
    turn = useRef<Promise<unknown>>(Promise.resolve());
  const take = useCallback((next: Revised) => {
    if (latest.current?.etag !== next.etag) {
      latest.current = next;
      setRevised(next);
    }
    setProblem(null);
    return next;
  }, []);
  const inTurn = useCallback(<Result>(work: () => Promise<Result>): Promise<Result> => {
    const result = turn.current.then(work);
    turn.current = result.catch(() => undefined);
    return result;
  }, []);
  const refresh = useCallback(
    () =>
      inTurn(async () => {
        try {
          take(await loadWorkspace());
        } catch (cause) {
          setProblem(messageOf(cause));
        }
      }),
    [take, inTurn],
  );
  const restore = useCallback(
    () =>
      inTurn(async () => {
        try {
          take(await restoreWorkspace());
        } catch (cause) {
          setProblem(messageOf(cause));
        }
      }),
    [take, inTurn],
  );
  /** Every change names what it changes, so it can be made again on a list that someone else has saved meanwhile. */
  const save = useCallback(
    (work: (current: Revised) => Promise<Revised>) =>
      inTurn(async () => {
        const current = latest.current ?? take(await loadWorkspace());
        try {
          return take(await work(current));
        } catch (cause) {
          const now = take(await loadWorkspace());
          if (isKind(cause, 'conflict')) return take(await work(now));
          throw cause;
        }
      }),
    [take, inTurn],
  );

  useEffect(() => {
    void refresh();
    const look = () => void refresh();
    window.addEventListener('focus', look);
    // Also what was saved in this window past this hook, as a deletion that is taken back.
    const unheard = [onSavedElsewhere(look), onSavedHere(look)];
    return () => {
      window.removeEventListener('focus', look);
      unheard.forEach(stop => stop());
    };
  }, [refresh]);

  const change = useCallback(
    async (work: Change) =>
      (
        await save(({ workspace, etag }) => {
          const next = work(workspace);
          return next === workspace ? Promise.resolve({ workspace, etag }) : saveWorkspace(next, etag);
        })
      ).workspace,
    [save],
  );
  const copy = useCallback(
    async (fromId: string, name: string) =>
      (await save(({ etag }) => copyVersion(fromId, name, etag))).workspace.versions.at(-1)!.id,
    [save],
  );
  const empty = useCallback(
    async (fromId: string, name: string, inCase: Case) =>
      (await save(({ etag }) => emptyVersion(fromId, name, inCase, etag))).workspace.versions.at(-1)!.id,
    [save],
  );
  const imported = useCallback(
    async (fromId: string, name: string, inCase: Case, csv: string, choices: Record<string, Choice>) =>
      (await save(({ etag }) => importedVersion(fromId, name, inCase, csv, choices, etag))).workspace.versions.at(-1)!
        .id,
    [save],
  );
  const adopt = useCallback(
    async (link: string, name: string, member?: string) =>
      (await save(({ etag }) => linkedVersion(link, name, etag, member))).workspace.versions.at(-1)!.id,
    [save],
  );
  const addFile = useCallback(
    async (yaml: string) => (await save(({ etag }) => fileVersion(yaml, etag))).workspace.versions.at(-1)!,
    [save],
  );
  const receive = useCallback(
    async (file: File, as: FileOpening['as'], target: string, member = '') =>
      (await save(({ etag }) => openedFile(file, as, target, member, etag))).workspace.versions.at(-1)!,
    [save],
  );
  const workspace = revised?.workspace ?? null;
  return useMemo(
    () => ({ workspace, problem, change, copy, empty, imported, adopt, addFile, receive, refresh, restore }),
    [workspace, problem, change, copy, empty, imported, adopt, addFile, receive, refresh, restore],
  );
}
