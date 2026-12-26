import { useEffect, useState, useSyncExternalStore } from 'react';
import { backend } from '../backend';
import { onSavedElsewhere } from '../backend/windows';
import type { ModuleChoice, Project } from '../generated/contracts';
import { bundleTargetMatches } from '../model/bundleChoices';
import { withPositionsRead } from '../model/knobPosition';
import { keepHistory, readHistory } from './historyStore';
import { lastRack, rememberRack } from './lastRack';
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
        importModules: request => backend().importModules(request),
        restatePassport: request => backend().restatePassport(request),
      },
      HISTORIES,
    ),
  );
  const state = useSyncExternalStore(session.subscribe, session.state);
  useEffect(() => {
    // The one used last may be gone, as after other data was opened.
    void session.open(lastRack()).then(opened => opened || session.open(null));
  }, [session]);
  const isThere = !!state.snapshot;
  useEffect(() => {
    if (!isThere) return;
    // Switching to a rack uses it, and so does coming back to its window.
    const remember = () => rememberRack(state.document);
    remember();
    window.addEventListener('focus', remember);
    return () => window.removeEventListener('focus', remember);
  }, [isThere, state.document]);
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
    applyBundle: (bundle: File, choices: ModuleChoice[], target: Project, importedTargetIds: string[]) =>
      session.applyBundle(bundle, choices, target, stored => bundleTargetMatches(stored, target, importedTargetIds)),
    discardRecoveryDraft: session.discardRecovery,
    dismissError: session.dismissError,
    dismissLastChange: session.dismissLastChange,
  };
}
