import type { Project } from '../../generated/contracts';
import { UNDO_STEPS } from '../../model/limits.ts';
import { preserveProjectReferences } from '../../model/preserveProjectReferences.ts';
import { withRepairs } from '../../model/repairs.ts';
import type { Way } from '../history/steps.ts';
import type { KeptHistory } from '../historyStore';
import { pushUndoSnapshot, recordRedoApplied, recordUndoApplied } from '../projectHistory.ts';
import type { About, HeldRack, Histories, History, LastChange } from '../session.ts';
import type { SessionStore } from './store.ts';

/** Counted across all documents, so that two changes never have the same number, and the later one has the higher. */
let serial = 0;
export const nextSerial = () => ++serial;

/** Undo and redo of one rack: kept beside it, and told about as the last change. */
export function createSessionHistory(rack: string | undefined, store: SessionStore, histories: Histories) {
  /** Kept beside the state that undo or redo goes to. */
  const about = new WeakMap<Project, About>();
  /** One thing known of the steps, as far as it has to outlive a reload. */
  const known = <Field extends 'title' | 'arrived'>(field: Field, { past, future }: History) =>
    new Map(
      [...past, ...future].flatMap(state => {
        const value = about.get(state)?.[field];
        return value ? [[state, value] as const] : [];
      }),
    );
  const show = ({ past, future }: History) => store.set({ past, future, lastChange: null });
  /** Takes over the history that goes with the project just saved. */
  const record = (history: History, saved: Project) => {
    show(history);
    void histories.keep(rack, {
      etag: store.state().snapshot!.revision,
      project: saved,
      ...history,
      titles: known('title', history),
      arrived: known('arrived', history),
    });
  };
  const tell = (how: LastChange['how'], before: Project, after: Project, known: About = {}) => {
    about.set(how === 'undone' ? after : before, known);
    store.set({ lastChange: { ...known, serial: nextSerial(), before, after, how } });
  };
  return {
    show,
    /** Takes over a history as it was kept. */
    restore(kept: History & Partial<Pick<KeptHistory, 'titles' | 'arrived'>>) {
      for (const [state, title] of kept.titles ?? []) about.set(state, { ...about.get(state), title });
      for (const [state, arrived] of kept.arrived ?? []) about.set(state, { ...about.get(state), arrived });
      show(kept);
    },
    /** What a file brought with the step that leads to this state. */
    arrivedWith: (target: Project) => about.get(target)?.arrived,
    forget: () => show({ past: [], future: [] }),
    /** The state the next step that way leads to from `current`, as it can be saved. */
    leadsTo(way: Way, current: Project): Project | undefined {
      const kept = store.state()[way === 'undo' ? 'past' : 'future'].at(-1);
      if (!kept) return undefined;
      const target = withRepairs(kept, current);
      if (target !== kept) about.set(target, about.get(kept) ?? {});
      return target;
    },
    /** Lets go of the next step that way, which can never be taken. */
    drop(way: Way) {
      const { past, future, snapshot } = store.state();
      record(
        way === 'undo' ? { past: past.slice(0, -1), future } : { past, future: future.slice(0, -1) },
        snapshot!.project,
      );
    },
    /** Takes over what was stored, keeping what did not change as it was. */
    adopt(answer: HeldRack) {
      const { snapshot } = store.state();
      store.set({
        snapshot: snapshot ? preserveProjectReferences(snapshot.project, answer) : answer,
        needsReload: false,
      });
    },
    /** A change that was saved. */
    changed(before: Project, after: Project, known?: About) {
      about.set(before, known ?? {});
      record({ past: pushUndoSnapshot(store.state().past, before, UNDO_STEPS), future: [] }, after);
      tell('done', before, after, known);
    },
    /** One step back or forth that was saved: `target` is the project now, `previous` the one before. */
    stepped(how: 'undone' | 'redone', past: Project[], future: Project[], previous: Project, target: Project) {
      about.set(previous, about.get(target) ?? {});
      record(
        how === 'undone' ? recordUndoApplied(past, future, previous) : recordRedoApplied(past, future, previous),
        target,
      );
      if (how === 'undone') tell(how, target, previous, about.get(target));
      else tell(how, previous, target, about.get(target));
    },
  };
}
export type SessionHistory = ReturnType<typeof createSessionHistory>;
