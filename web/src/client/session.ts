/**
 * The open rack and everything that changes it: opening, saving, undo and redo, imports, and what to do when a save does
 * not work. It knows no view; `useProject` is how React sees it.
 */
import type {
  ImportedModules,
  ModuleChoice,
  ModuleImport,
  PassportChange,
  Project,
  RackSave,
  RackState,
} from '../generated/contracts';
import { RACK_ID } from '../planning/model/workspace.ts';
import type { KeptHistory } from './historyStore';
import { preserveProjectReferences, sameContent } from '../model/preserveProjectReferences.ts';
import { createSessionHistory } from './session/history.ts';
import { createSessionStore, messageOf } from './session/store.ts';
import { createWrite } from './session/write.ts';

/** A project somewhere else than the live rack, such as a plan: the version of the rack it is. */
export type Document = { rack: string; name: string };

export type Change = (project: Project) => Project;
/** What is known about a change besides its effect. `lead` are the modules it was about. */
export type About = { title?: string; lead?: ReadonlySet<string>; arrived?: readonly string[] };
/** The latest thing that was saved: a change, or one taken back or made again. `before` and `after` are always those of the change itself. */
export type LastChange = About & { serial: number; before: Project; after: Project; how: 'done' | 'undone' | 'redone' };
export type SaveState = 'unknown' | 'saving' | 'saved' | 'rejected' | 'uncertain';
export type History = { past: Project[]; future: Project[] };

/** Where racks are kept. */
export type Racks = {
  loadRack(request: { rack?: string }): Promise<RackState>;
  saveRack(request: RackSave): Promise<RackState>;
  importModules(request: ModuleImport): Promise<ImportedModules>;
  restatePassport(request: PassportChange): Promise<void>;
};
export type Histories = {
  read(rack: string | undefined): Promise<KeptHistory | null>;
  keep(rack: string | undefined, history: KeptHistory): Promise<void>;
};

export type SessionState = History & {
  snapshot: RackState | null;
  /** Which project the snapshot is. Both only ever change together; null is the live rack. */
  document: Document | null;
  busy: boolean;
  error: string;
  saveState: SaveState;
  needsReload: boolean;
  lastChange: LastChange | null;
  /** A change that was not saved, to download or discard. */
  recoveryDraft: Project | null;
  recoveryImportFile: File | null;
  /** Where the unsaved copy belongs. Another version may be opened before it is dealt with. */
  recoveryFrom: Document | null;
};

const START: SessionState = {
  snapshot: null,
  document: null,
  busy: false,
  error: '',
  saveState: 'unknown',
  needsReload: false,
  past: [],
  future: [],
  lastChange: null,
  recoveryDraft: null,
  recoveryImportFile: null,
  recoveryFrom: null,
};

export function createSession(racks: Racks, histories: Histories) {
  /** Another window has changed something while this one was busy. */
  let behind = false;
  const store = createSessionStore(START, () => {
    if (behind) void follow();
  });
  const { set, run } = store;
  const history = createSessionHistory(store, histories);
  const write = createWrite(racks, store, history);

  const writable = () => {
    const { snapshot, needsReload } = store.state();
    return snapshot && !needsReload ? snapshot.project : null;
  };
  const save = (madeIn: string, project: Project) => (revision: string, rack: string | undefined) =>
    racks.saveRack({ rack, revision, madeIn, project });

  /** Opens a project; null is the live rack. */
  const open = (wanted: Document | null) =>
    run(async () => {
      const rack = wanted?.rack;
      const [current, stored] = await Promise.all([racks.loadRack({ rack }), histories.read(rack)]);
      // A history also belongs to a rack with the same content, whose modules the library may have changed since. The
      // core brings each step up to date as it is saved.
      const kept =
        stored && (stored.etag === current.revision || sameContent(stored.project, current.project)) ? stored : null;
      set({
        snapshot: kept ? preserveProjectReferences(kept.project, current) : current,
        document: wanted,
        needsReload: false,
        saveState: 'saved',
      });
      if (kept) history.restore(kept);
      else history.forget();
      return true;
    }, true);

  /** Takes over what another window has saved, with the history it kept. Nothing happens if the open rack is the same. */
  async function follow(): Promise<void> {
    const { busy, snapshot, needsReload, document } = store.state();
    if (busy) {
      behind = true;
      return;
    }
    behind = false;
    // An unsaved copy or a conflict is dealt with first; reloading then brings everything up to date.
    if (!snapshot || needsReload || store.recovering()) return;
    const rack = document?.rack,
      { revision } = snapshot;
    try {
      const current = await racks.loadRack({ rack });
      const stored = current.revision === revision ? null : await histories.read(rack);
      // Something done here meanwhile counts more; it is judged against what is stored when it is saved.
      const now = store.state();
      if (
        current.revision === revision ||
        now.busy ||
        now.snapshot!.revision !== revision ||
        now.document?.rack !== rack
      )
        return;
      history.adopt(current);
      history.restore(stored?.etag === current.revision ? stored : { past: [], future: [] });
    } catch (cause) {
      set({ error: messageOf(cause) });
    }
  }

  const step = (how: 'undone' | 'redone', madeIn: string) =>
    run(async () => {
      const project = writable(),
        { past, future } = store.state(),
        target = (how === 'undone' ? past : future).at(-1);
      if (!project || !target) return false;
      const arrived = history.arrivedWith(target),
        rack = store.state().document?.rack;
      const restate = async (present: boolean) => {
        if (arrived?.length) await racks.restatePassport({ rack, states: [...arrived], present });
      };
      // Taken out before and put in after: whatever fails, nothing counts as built on that is not.
      if (how === 'undone') await restate(false);
      if (
        !(await write({
          what: how === 'undone' ? 'undo' : 'redo',
          target,
          operation: save(madeIn, target),
          unsaved: { recoveryDraft: target },
        }))
      )
        return false;
      if (how === 'redone') await restate(true);
      history.stepped(how, past, future, project, target);
      return true;
    });

  /** A file that went in is no longer an unsaved one. */
  const done = (file: File) => {
    if (store.state().recoveryImportFile === file) store.recover({ recoveryImportFile: null });
  };

  return {
    subscribe: store.subscribe,
    state: store.state,
    open,
    reload: () => open(store.state().document),
    follow,
    commit: (madeIn: string, change: Change, lead?: ReadonlySet<string>, named?: { title: string }) =>
      run(async () => {
        const project = writable();
        if (!project) return false;
        const next = change(project);
        if (next === project) return false;
        if (
          !(await write({
            what: 'change',
            target: next,
            operation: save(madeIn, next),
            unsaved: { recoveryDraft: next },
          }))
        )
          return false;
        history.changed(project, next, { ...named, lead });
        return true;
      }),
    undo: (madeIn: string) => step('undone', madeIn),
    redo: (madeIn: string) => step('redone', madeIn),
    applyBundle: (bundle: File, choices: ModuleChoice[], target: Project, matches: (stored: Project) => boolean) =>
      run(async () => {
        const project = writable();
        if (!project) return false;
        const applied = await write({
          what: 'change',
          target,
          matches,
          unsaved: { recoveryImportFile: bundle },
          operation: async (revision, rack) => ({
            ...(await racks.importModules({ rack, revision, madeIn: rack ?? RACK_ID, bundle, choices })),
            warnings: [],
          }),
        });
        if (!applied) return false;
        history.changed(project, target);
        done(bundle);
        return true;
      }),
    discardRecovery: () => set({ recoveryDraft: null, recoveryImportFile: null, recoveryFrom: null, error: '' }),
    dismissError: () => set({ error: '' }),
    dismissLastChange: () => set({ lastChange: null }),
  };
}
export type Session = ReturnType<typeof createSession>;
