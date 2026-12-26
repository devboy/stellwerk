import type { SessionState } from '../session.ts';
import type { Page, PageState } from './page.ts';

export const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

type Own = Omit<SessionState, keyof PageState>;

/** The state of a session with that of its page, those who listen to it, and the rule of one thing at a time. */
export function createSessionStore(initial: Own, page: Page, afterwards: () => void) {
  let own = initial;
  let merged: { own: Own; page: PageState; state: SessionState } | null = null;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach(listener => listener());
  const state = (): SessionState => {
    const shared = page.state();
    if (merged?.own !== own || merged.page !== shared) merged = { own, page: shared, state: { ...own, ...shared } };
    return merged.state;
  };
  const set = (next: Partial<Own>) => {
    own = { ...own, ...next };
    tell();
  };
  const recovering = () => !!page.state().recoveryDraft || !!page.state().recoveryImportFile;
  return {
    state,
    set,
    recovering,
    subscribe(listener: () => void) {
      listeners.add(listener);
      const unheard = page.subscribe(listener);
      return () => {
        listeners.delete(listener);
        unheard();
      };
    },
    /** Keeps the copy that could not be saved, and where it belongs. */
    recover: (copy: { recoveryDraft?: PageState['recoveryDraft']; recoveryImportFile?: File | null }) =>
      page.set({ ...copy, recoveryFrom: own.document }),
    fail: (error: string) => page.set({ error }),
    /** One thing at a time; a second one is not done. */
    async run(operation: () => Promise<boolean>, allowRecovery = false): Promise<boolean> {
      if (own.busy) return false;
      if (!allowRecovery && recovering()) {
        page.set({ error: 'Download or discard the unsaved copy before changing anything else.' });
        return false;
      }
      set({ busy: true });
      page.set({ error: '' });
      try {
        return await operation();
      } catch (cause) {
        page.set({ error: messageOf(cause) });
        return false;
      } finally {
        set({ busy: false });
        afterwards();
      }
    },
  };
}
export type SessionStore = ReturnType<typeof createSessionStore>;
