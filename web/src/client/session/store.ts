import type { SessionState } from '../session.ts';

export const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The state of a session, those who listen to it, and the rule of one thing at a time. */
export function createSessionStore(initial: SessionState, afterwards: () => void) {
  let state = initial;
  const listeners = new Set<() => void>();
  const set = (next: Partial<SessionState>) => {
    state = { ...state, ...next };
    listeners.forEach(listener => listener());
  };
  const recovering = () => !!state.recoveryDraft || !!state.recoveryImportFile;
  return {
    state: () => state,
    set,
    recovering,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Keeps the copy that could not be saved, and where it belongs. */
    recover: (copy: { recoveryDraft?: SessionState['recoveryDraft']; recoveryImportFile?: File | null }) =>
      set({ ...copy, recoveryFrom: state.document }),
    /** One thing at a time; a second one is not done. */
    async run(operation: () => Promise<boolean>, allowRecovery = false): Promise<boolean> {
      if (state.busy) return false;
      if (!allowRecovery && recovering()) {
        set({ error: 'Download or discard the unsaved copy before changing anything else.' });
        return false;
      }
      set({ busy: true, error: '' });
      try {
        return await operation();
      } catch (cause) {
        set({ error: messageOf(cause) });
        return false;
      } finally {
        set({ busy: false });
        afterwards();
      }
    },
  };
}
export type SessionStore = ReturnType<typeof createSessionStore>;
