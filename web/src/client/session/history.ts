import type { Project } from '../../generated/contracts';
import { preserveProjectReferences } from '../../model/preserveProjectReferences.ts';
import { pushUndoSnapshot, recordRedoApplied, recordUndoApplied } from '../projectHistory.ts';
import type { About, Histories, History, LastChange } from '../session.ts';
import type { RackState } from '../../generated/contracts';
import type { SessionStore } from './store.ts';

const HISTORY_LIMIT = 60;
/** Counted across all documents, so that two changes never have the same number, and the later one has the higher. */
let serial = 0;
export const nextSerial = () => ++serial;

/** Undo and redo of one rack: kept beside it, and told about as the last change. */
export function createSessionHistory(rack: string | undefined, store: SessionStore, histories: Histories) {
  /** Kept beside the state that undo or redo goes to. */
  const about = new WeakMap<Project, About>();
  const show = ({ past, future }: History) => store.set({ past, future, lastChange: null });
  /** Takes over the history that goes with the project just saved. */
  const record = (history: History, saved: Project) => {
    show(history);
    void histories.keep(rack, { etag: store.state().snapshot!.revision, project: saved, ...history });
  };
  const tell = (how: LastChange['how'], before: Project, after: Project, known: About = {}) => {
    about.set(how === 'undone' ? after : before, known);
    store.set({ lastChange: { ...known, serial: nextSerial(), before, after, how } });
  };
  return {
    show,
    forget: () => show({ past: [], future: [] }),
    /** Takes over what was stored, keeping what did not change as it was. */
    adopt(answer: RackState) {
      const { snapshot } = store.state();
      store.set({
        snapshot: snapshot ? preserveProjectReferences(snapshot.project, answer) : answer,
        needsReload: false,
      });
    },
    /** A change that was saved. */
    changed(before: Project, after: Project, known?: About) {
      record({ past: pushUndoSnapshot(store.state().past, before, HISTORY_LIMIT), future: [] }, after);
      tell('done', before, after, known);
    },
    /** One step back or forth that was saved: `target` is the project now, `previous` the one before. */
    stepped(how: 'undone' | 'redone', past: Project[], future: Project[], previous: Project, target: Project) {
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
