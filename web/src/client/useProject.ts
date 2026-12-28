import { useEffect, useState, useSyncExternalStore } from 'react';
import { backend } from '../backend';
import { onSavedElsewhere } from '../backend/windows';
import type { ModuleChoice, Project } from '../generated/contracts';
import { bundleTargetMatches } from '../model/bundleChoices';
import { withPositionsRead } from '../model/knobPosition';
import { deletedOnes, deleteVersions, RACK_ID, restoreVersions } from '../planning/model/workspace';
import { keepDeskRecord, keepHistory, readDeskRecord, readHistory } from './historyStore';
import { createRacks } from './desk/racks';
import { learnRackNames } from './rackNames';
import { lastRack, rememberRack } from './lastRack';

export type { LastChange } from './session';

/** What an earlier Stellwerk kept says a name in every step, which nothing here does any more. */
async function readUnnamed(rack: string | undefined) {
  const kept = await readHistory(rack);
  if (kept) for (const state of [kept.project, ...kept.past, ...kept.future]) state.name = '';
  return kept;
}
const HISTORIES = { read: readUnnamed, keep: keepHistory };

/** The project at hand and what can be done with it. */
export function useProject() {
  const [racks] = useState(() =>
    createRacks(
      {
        // What earlier versions saved as a setting is read as a position, or else kept in the module's note.
        loadRack: async request => {
          const loaded = await backend().loadRack(request);
          learnRackNames([{ id: request.rack ?? RACK_ID, name: loaded.name }]);
          const { name: _, ...held } = loaded;
          return { ...held, project: withPositionsRead(held.project) };
        },
        saveRack: request => backend().saveRack(request),
        importModules: request => backend().importModules(request),
        restatePassport: request => backend().restatePassport(request),
      },
      HISTORIES,
      {
        store: {
          loadDesks: () => backend().loadDesks(),
          changeDesk: change => backend().changeDesk(change),
        },
        histories: {
          read: desk => readDeskRecord(`desk/${desk}`),
          keep: (desk, history) => keepDeskRecord(`desk/${desk}`, history),
        },
        deletedRacks: async () => {
          const { workspace } = await backend().loadPlanning();
          return new Set(deletedOnes(workspace).versions.map(({ id }) => id));
        },
        setDeleted: async (racks, deleted) => {
          const { workspace, revision } = await backend().loadPlanning();
          await backend().savePlanning({
            workspace: (deleted ? deleteVersions : restoreVersions)(workspace, racks),
            revision,
          });
        },
        deletions: {
          read: () => readDeskRecord('deletions'),
          keep: deletions => keepDeskRecord('deletions', deletions),
        },
        journal: desk => ({
          read: () => readDeskRecord(`journal/${desk}`),
          keep: stacks => keepDeskRecord(`journal/${desk}`, stacks),
        }),
      },
    ),
  );
  const state = useSyncExternalStore(racks.subscribe, racks.state);
  const desk = useSyncExternalStore(racks.subscribe, racks.desk),
    otherRacks = useSyncExternalStore(racks.subscribe, racks.others),
    deskSought = useSyncExternalStore(racks.subscribe, racks.deskSought);
  useEffect(() => {
    // The one used last may be gone, as after other data was opened.
    void racks.take(lastRack()).then(opened => opened || racks.take(null));
  }, [racks]);
  const isThere = !!state.snapshot;
  useEffect(() => {
    if (!isThere) return;
    // Switching to a rack uses it, and so does coming back to its window.
    const remember = () => rememberRack(state.document);
    remember();
    window.addEventListener('focus', remember);
    return () => window.removeEventListener('focus', remember);
  }, [isThere, state.document]);
  useEffect(() => onSavedElsewhere(() => void racks.follow()), [racks]);
  const { snapshot, past, future, recoveryDraft, recoveryImportFile } = state;

  return {
    racks,
    project: snapshot?.project,
    warnings: snapshot?.warnings ?? [],
    document: state.document,
    busy: state.busy,
    error: state.error,
    saveState: state.saveState,
    needsReload: state.needsReload,
    hasRecovery: !!recoveryDraft || !!recoveryImportFile,
    recoveryDraft,
    recoveryImportFile,
    recoveryFrom: state.recoveryFrom,
    past,
    future,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    lastChange: state.lastChange,
    load: racks.reload,
    open: racks.take,
    commit: racks.commit,
    desk,
    deskSought,
    otherRacks,
    changeDesk: racks.changeDesk,
    changeBoth: racks.changeBoth,
    changeTags: racks.changeTags,
    changeTogether: racks.changeTogether,
    upcoming: racks.upcoming,
    deletedRacks: racks.deleted,
    undo: racks.undo,
    redo: racks.redo,
    applyBundle: (bundle: File, choices: ModuleChoice[], target: Project, importedTargetIds: string[]) =>
      racks.applyBundle(bundle, choices, target, stored => bundleTargetMatches(stored, target, importedTargetIds)),
    discardRecoveryDraft: racks.discardRecovery,
    dismissError: racks.dismissError,
    dismissLastChange: racks.dismissLastChange,
  };
}
