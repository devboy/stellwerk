import { useEffect, useState, useSyncExternalStore } from 'react';
import { backend } from '../backend';
import { onSavedElsewhere } from '../backend/windows';
import type { ModuleChoice, Project } from '../generated/contracts';
import { bundleTargetMatches } from '../model/bundleChoices';
import { withPositionsRead } from '../model/knobPosition';
import { RACK_ID } from '../planning/model/workspace';
import { keepDeskRecord, keepHistory, readDeskRecord, readDeskRecords, readHistory } from './historyStore';
import { createRacks } from './desk/racks';
import { pageDesks } from './store/pageDesks';
import { learnRackNames } from './rackNames';
import { openLastRack, rememberWhileShown } from './inView/lastRack';
import { pageRackList } from './store/pageRackList';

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
        store: pageDesks,
        histories: {
          read: desk => readDeskRecord(`desk/${desk}`),
          keep: (desk, history) => keepDeskRecord(`desk/${desk}`, history),
        },
        deletedRacks: pageRackList.deletedRacks,
        setDeleted: pageRackList.setDeleted,
        steps: {
          journals: {
            read: () => readDeskRecords('journal/'),
            keep: (id, journal) => keepDeskRecord(`journal/${id}`, journal),
          },
          deletions: {
            read: () => readDeskRecord('deletions'),
            keep: deletions => keepDeskRecord('deletions', deletions),
          },
        },
      },
    ),
  );
  const state = useSyncExternalStore(racks.subscribe, racks.state);
  const desk = useSyncExternalStore(racks.subscribe, racks.desk),
    otherRacks = useSyncExternalStore(racks.subscribe, racks.others),
    inView = useSyncExternalStore(racks.subscribe, racks.inView),
    deskSought = useSyncExternalStore(racks.subscribe, racks.deskSought),
    deletedElsewhere = useSyncExternalStore(racks.subscribe, racks.deletedElsewhere);
  useEffect(() => void openLastRack(racks.take, racks.takeDesk), [racks]);
  const isThere = !!state.snapshot,
    alone = inView.rack === null ? inView.desk : null;
  useEffect(() => {
    if (alone !== null) return rememberWhileShown({ desk: alone });
    return isThere ? rememberWhileShown(state.document) : undefined;
  }, [alone, isThere, state.document]);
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
    takeDesk: racks.takeDesk,
    inView,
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
    deleteDesk: racks.deleteDesk,
    renameDesk: racks.renameDesk,
    broughtBack: racks.broughtBack,
    deletedElsewhere,
    undo: racks.undo,
    nextStep: racks.nextStep,
    lastElsewhere: racks.lastElsewhere,
    redo: racks.redo,
    applyBundle: (bundle: File, choices: ModuleChoice[], target: Project, importedTargetIds: string[]) =>
      racks.applyBundle(bundle, choices, target, stored => bundleTargetMatches(stored, target, importedTargetIds)),
    discardRecoveryDraft: racks.discardRecovery,
    dismissError: racks.dismissError,
    dismissLastChange: racks.dismissLastChange,
  };
}
