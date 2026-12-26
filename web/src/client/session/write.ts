import type { Project, RackState } from '../../generated/contracts';
import { reconcile } from '../reconcile.ts';
import type { Racks } from '../session.ts';
import type { SessionHistory } from './history.ts';
import { messageOf, type SessionStore } from './store.ts';

export type Write = {
  what: 'change' | 'undo' | 'redo' | 'import';
  target?: Project;
  operation(revision: string, rack: string | undefined): Promise<RackState>;
  matches?(stored: Project): boolean;
  unsaved: { recoveryDraft?: Project; recoveryImportFile?: File };
};

/**
 * One write, and whatever became of it. True if the change is saved. Otherwise the unsaved copy is kept, and the history
 * forgotten if the stored project is no longer the one it leads to.
 */
export function createWrite(racks: Racks, store: SessionStore, history: SessionHistory) {
  return async ({ what, target, operation, matches, unsaved }: Write): Promise<boolean> => {
    const previous = store.state().snapshot?.project,
      rack = store.state().document?.rack;
    store.set({ saveState: 'saving' });
    try {
      history.adopt(await operation(store.state().snapshot!.revision, rack));
      store.set({ saveState: 'saved' });
      return true;
    } catch (cause) {
      let stored: RackState;
      try {
        stored = await racks.loadRack({ rack });
      } catch {
        store.set({
          needsReload: true,
          saveState: 'uncertain',
          error: `The app got no answer, so your ${what} may not be saved. Reload to check.`,
        });
        store.recover(unsaved);
        history.forget();
        return false;
      }
      history.adopt(stored);
      const outcome = reconcile({ previous, target, stored: stored.project, matches });
      if (outcome === 'applied') {
        store.set({ saveState: 'saved', error: 'Your change is saved, although the connection was interrupted.' });
        return true;
      }
      store.recover(unsaved);
      if (outcome === 'refused') store.set({ saveState: 'rejected', error: messageOf(cause) });
      else {
        store.set({
          needsReload: true,
          saveState: 'uncertain',
          error: `The project was changed elsewhere. Your ${what} was not applied. Reload to continue.`,
        });
        history.forget();
      }
      return false;
    }
  };
}
