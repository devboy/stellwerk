import type { SessionState } from '../session.ts';

/** What the open racks have in common: what went wrong last, and the one unsaved copy, which holds up every change. */
export type PageState = Pick<SessionState, 'error' | 'recoveryDraft' | 'recoveryImportFile' | 'recoveryFrom'>;

export function createPage() {
  let state: PageState = { error: '', recoveryDraft: null, recoveryImportFile: null, recoveryFrom: null };
  const listeners = new Set<() => void>();
  return {
    state: () => state,
    set(next: Partial<PageState>) {
      state = { ...state, ...next };
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export type Page = ReturnType<typeof createPage>;
