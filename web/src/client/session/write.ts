import { isKind } from '../../backend/errors.ts';
import type { Project } from '../../generated/contracts';
import type { Taken } from '../history/history.ts';
import { reconcile } from '../reconcile.ts';
import type { HeldRack, Racks } from '../session.ts';
import type { SessionHistory } from './history.ts';
import { messageOf, type SessionStore } from './store.ts';

export type Write = {
  what: 'change' | 'undo' | 'redo';
  target?: Project;
  operation(revision: string): Promise<HeldRack>;
  matches?(stored: Project): boolean;
  unsaved: { recoveryDraft?: Project; recoveryImportFile?: File };
};

/**
 * One write, and whatever became of it. `done` if the change is saved. Otherwise the unsaved copy is kept unless the
 * rules refused the change, and the history forgotten if the stored project is no longer the one it leads to.
 */
export function createWrite(rack: string | undefined, racks: Racks, store: SessionStore, history: SessionHistory) {
  return async ({ what, target, operation, matches, unsaved }: Write): Promise<Taken> => {
    const previous = store.state().snapshot?.project;
    store.set({ saveState: 'saving' });
    try {
      history.adopt(await operation(store.state().snapshot!.revision));
      store.set({ saveState: 'saved' });
      return 'done';
    } catch (cause) {
      let stored: HeldRack;
      try {
        stored = await racks.loadRack({ rack });
      } catch {
        store.set({ needsReload: true, saveState: 'uncertain' });
        store.fail(`The app got no answer, so your ${what} may not be saved. Reload to check.`);
        store.recover(unsaved);
        history.forget();
        return 'failed';
      }
      history.adopt(stored);
      const outcome = reconcile({ previous, target, stored: stored.project, matches });
      if (outcome === 'applied') {
        store.set({ saveState: 'saved' });
        store.fail('Your change is saved, although the connection was interrupted.');
        return 'done';
      }
      if (outcome === 'refused') {
        // A change the rules refuse would be refused again, so no copy of it is worth keeping.
        if (!isKind(cause, 'invalid') && !isKind(cause, 'locked')) store.recover(unsaved);
        store.set({ saveState: 'rejected' });
        store.fail(messageOf(cause));
        if (isKind(cause, 'invalid')) return { refused: messageOf(cause) };
      } else {
        store.recover(unsaved);
        store.set({ needsReload: true, saveState: 'uncertain' });
        store.fail(`The project was changed elsewhere. Your ${what} was not applied. Reload to continue.`);
        history.forget();
      }
      return 'failed';
    }
  };
}
