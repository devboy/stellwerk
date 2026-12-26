import { useEffect, useState, useSyncExternalStore } from 'react';
import { backend } from '../backend';
import { onSavedElsewhere } from '../backend/windows';
import type { ModuleChoice, Project } from '../generated/contracts';
import { bundleTargetMatches } from '../model/bundleChoices';
import { withPositionsRead } from '../model/knobPosition';
import { keepHistory, readHistory } from './historyStore';
import { createSession } from './session';

export type { LastChange } from './session';

const HISTORIES = { read: readHistory, keep: keepHistory };

/** The open project and what can be done with it. */
export function useProject() {
  const [session] = useState(() =>
    createSession(
      {
        // What earlier versions saved as a setting is read as a position, or else kept in the module's note.
        loadRack: async request => {
          const loaded = await backend().loadRack(request);
          return { ...loaded, project: withPositionsRead(loaded.project) };
        },
        saveRack: request => backend().saveRack(request),
        importRack: request => backend().importRack(request),
        importModules: request => backend().importModules(request),
      },
      HISTORIES,
    ),
  );
  const state = useSyncExternalStore(session.subscribe, session.state);
  useEffect(() => {
    void session.open(null);
  }, [session]);
  useEffect(() => onSavedElsewhere(() => void session.follow()), [session]);
  const { snapshot, past, future, recoveryDraft, recoveryImportFile } = state;

  return {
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
    load: session.reload,
    open: session.open,
    commit: session.commit,
    undo: session.undo,
    redo: session.redo,
    importFile: session.importFile,
    applyBundle: (bundle: File, choices: ModuleChoice[], target: Project, importedTargetIds: string[]) =>
      session.applyBundle(bundle, choices, target, stored => bundleTargetMatches(stored, target, importedTargetIds)),
    discardRecoveryDraft: session.discardRecovery,
    dismissError: session.dismissError,
    dismissLastChange: session.dismissLastChange,
  };
}
