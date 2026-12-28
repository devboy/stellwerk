/**
 * One rack and everything that changes it: opening, saving, undo and redo, imports, and what to do when a save does not
 * work. Several can be open beside each other; `desk/racks` holds them. It knows no view.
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
import type { Taken } from './history/history.ts';
import type { Way } from './history/steps.ts';
import type { KeptHistory } from './historyStore';
import { rackNameOf } from './rackNames.ts';
import { preserveProjectReferences, sameContent } from '../model/preserveProjectReferences.ts';
import { createSessionHistory } from './session/history.ts';
import { createPage, type Page } from './session/page.ts';
import { createSessionStore, messageOf } from './session/store.ts';
import { createWrite } from './session/write.ts';

/** A project somewhere else than the live rack, such as a plan: the version of the rack it is. What it is called is in `rackNames`. */
export type Document = { rack: string };

/** A rack as it is held here. What it is called is not among it. */
export type HeldRack = Omit<RackState, 'name'>;
export type Change = (project: Project) => Project;
/** What is known about a change besides its effect. `lead` are the modules it was about. */
export type About = { title?: string; lead?: ReadonlySet<string>; arrived?: readonly string[] };
/** The latest thing that was saved: a change, or one taken back or made again. `before` and `after` are always those of the change itself. */
export type LastChange = About & {
  serial: number;
  how: 'done' | 'undone' | 'redone';
  /** The rack it is in, if not the one at hand. */ in?: string;
} & (
    | { before: Project; after: Project }
    /** A change that is only told by its title, as one of a desk. */
    | { before?: undefined; after?: undefined; title: string }
  );
export type SaveState = 'unknown' | 'saving' | 'saved' | 'rejected' | 'uncertain';
export type History = { past: Project[]; future: Project[] };

/** Where racks are kept. */
export type Racks = {
  loadRack(request: { rack?: string }): Promise<HeldRack>;
  saveRack(request: RackSave): Promise<HeldRack>;
  importModules(request: ModuleImport): Promise<ImportedModules>;
  restatePassport(request: PassportChange): Promise<void>;
};
export type Histories = {
  read(rack: string | undefined): Promise<KeptHistory | null>;
  keep(rack: string | undefined, history: KeptHistory): Promise<void>;
};

export type SessionState = History & {
  snapshot: HeldRack | null;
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

export const START = {
  snapshot: null,
  document: null,
  busy: false,
  saveState: 'unknown' as SaveState,
  needsReload: false,
  past: [],
  future: [],
  lastChange: null,
};

/** The session of one rack; `rack` is undefined for the live one. */
export function createSession(
  rack: string | undefined,
  racks: Racks,
  histories: Histories,
  page: Page = createPage(),
  nameOf: (rack: string) => string = rackNameOf,
) {
  /** Another window has changed something while this one was busy. */
  let behind = false;
  /** The history kept was not that of the rack read: the window that saved it may only just be keeping it. */
  let awaited = false;
  const store = createSessionStore(START, page, () => {
    if (behind) void follow();
  });
  const { set } = store;
  const history = createSessionHistory(rack, store, histories);
  const write = createWrite(rack, racks, store, history);

  const writable = () => {
    const { snapshot, needsReload } = store.state();
    return snapshot && !needsReload ? snapshot.project : null;
  };
  const save = (project: Project) => (revision: string) =>
    racks.saveRack({ rack, revision, madeIn: rack ?? RACK_ID, project });

  const name = () => nameOf(rack ?? RACK_ID);

  const read = () =>
    store.run(async () => {
      const [current, stored] = await Promise.all([racks.loadRack({ rack }), histories.read(rack)]);
      // A history also belongs to a rack with the same content, whose modules the library may have changed since. The
      // core brings each step up to date as it is saved.
      const kept =
        stored && (stored.etag === current.revision || sameContent(stored.project, current.project)) ? stored : null;
      awaited = !kept;
      const { snapshot } = store.state(),
        base = snapshot?.revision === current.revision ? snapshot.project : (kept?.project ?? snapshot?.project);
      set({
        snapshot: base ? preserveProjectReferences(base, current) : current,
        needsReload: false,
        saveState: 'saved',
      });
      if (kept) history.restore(kept);
      else history.forget();
      return true;
    }, true);
  /** Reads the rack and its history. Again, it brings the session up to date and keeps what did not change. */
  let reading: Promise<boolean> | null = null;
  const load = () => (reading ??= read().finally(() => (reading = null)));

  /** Takes over what another window has saved, with the history it kept. Nothing happens if the open rack is the same. */
  async function follow(): Promise<void> {
    const { busy, snapshot, needsReload } = store.state();
    if (busy) {
      behind = true;
      return;
    }
    behind = false;
    // An unsaved copy or a conflict is dealt with first; reloading then brings everything up to date.
    if (!snapshot || needsReload || store.recovering()) return;
    const { revision } = snapshot,
      // Only while there is no step of its own, which what is read would replace.
      bare = !store.state().past.length && !store.state().future.length;
    try {
      const current = await racks.loadRack({ rack }),
        same = current.revision === revision;
      if (same && !(awaited && bare)) return;
      const stored = await histories.read(rack),
        kept = stored?.etag === current.revision ? stored : null;
      // Something done here meanwhile counts more; it is judged against what is stored when it is saved.
      const now = store.state();
      if ((same && !kept) || now.busy || now.snapshot!.revision !== revision) return;
      awaited = !kept;
      history.adopt(current);
      history.restore(kept ?? { past: [], future: [] });
    } catch (cause) {
      store.fail(messageOf(cause));
    }
  }

  /** One step of its own history back or forth. An unsaved copy holds it up, unless it takes back half of a step. */
  const step = async (way: Way, despiteRecovery = false): Promise<Taken> => {
    let unsaved = 'failed' as Exclude<Taken, 'done'>;
    const done = await store.run(async () => {
      const project = writable(),
        { past, future } = store.state(),
        target = project && history.leadsTo(way, project);
      if (!project || !target) return false;
      const arrived = history.arrivedWith(target);
      const restate = async (present: boolean) => {
        if (arrived?.length) await racks.restatePassport({ rack, states: [...arrived], present });
      };
      // Taken out before and put in after: whatever fails, nothing counts as built on that is not.
      if (way === 'undo') await restate(false);
      const written = await write({ what: way, target, operation: save(target), unsaved: { recoveryDraft: target } });
      if (written !== 'done') {
        unsaved = written;
        return false;
      }
      if (way === 'redo') await restate(true);
      history.stepped(way === 'undo' ? 'undone' : 'redone', past, future, project, target);
      return true;
    }, despiteRecovery);
    return done ? 'done' : unsaved;
  };

  /** A file that went in is no longer an unsaved one. */
  const done = (file: File) => {
    if (store.state().recoveryImportFile === file) page.set({ recoveryImportFile: null });
  };

  return {
    /** Which one it is. */
    rack: rack ?? RACK_ID,
    subscribe: store.subscribe,
    state: store.state,
    name,
    /** Is told which rack it is, as it comes to hand. What was said about it before is past. */
    take(document: Document | null) {
      set({ document, lastChange: null, saveState: store.state().snapshot ? 'saved' : store.state().saveState });
    },
    load,
    ready: () => !!store.state().snapshot && !store.state().needsReload,
    busy: () => store.state().busy,
    follow,
    has: (way: Way) => store.state()[way === 'undo' ? 'past' : 'future'].length > 0,
    revision: () => store.state().snapshot?.revision,
    /** Brings the rack up to date and says why it cannot be changed, or null. */
    async obstacle(): Promise<string | null> {
      await follow();
      if (store.recovering()) return 'Download or discard the unsaved copy before changing anything else.';
      return store.state().needsReload ? `${name()} has to be loaded again first` : null;
    },
    step,
    drop: history.drop,
    commit: (change: Change, lead?: ReadonlySet<string>, named?: Omit<About, 'lead'>) =>
      store.run(async () => {
        const project = writable();
        if (!project) return false;
        const next = change(project);
        if (next === project) return false;
        const written = await write({
          what: 'change',
          target: next,
          operation: save(next),
          unsaved: { recoveryDraft: next },
        });
        if (written !== 'done') return false;
        history.changed(project, next, { ...named, lead });
        return true;
      }),
    applyBundle: (bundle: File, choices: ModuleChoice[], target: Project, matches: (stored: Project) => boolean) =>
      store.run(async () => {
        const project = writable();
        if (!project) return false;
        const applied = await write({
          what: 'change',
          target,
          matches,
          unsaved: { recoveryImportFile: bundle },
          operation: async revision => ({
            ...(await racks.importModules({ rack, revision, madeIn: rack ?? RACK_ID, bundle, choices })),
            warnings: [],
          }),
        });
        if (applied !== 'done') return false;
        history.changed(project, target);
        done(bundle);
        return true;
      }),
    dismissLastChange: () => set({ lastChange: null }),
  };
}
export type Session = ReturnType<typeof createSession>;
