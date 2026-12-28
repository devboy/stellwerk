/**
 * A desk as a document: what stands on it, saved change by change, with its own undo, which makes the opposite change
 * that each save answered with. It knows no view.
 */
import { BackendError, isKind } from '../../backend/errors.ts';
import { type Desk, type DeskChange, type DeskOp } from '../../generated/contracts.ts';
import { emptyDesk } from '../../model/desk/ownDesk.ts';
import type { DeskHolder } from '../store/deskHolder.ts';
import { nextSerial } from '../session/history.ts';
import { messageOf } from '../session/store.ts';
import type { Page } from '../session/page.ts';
import type { Taken } from '../history/history.ts';
import type { Way } from '../history/steps.ts';
import { UNDO_STEPS } from '../../model/limits.ts';

export type DeskStore = Pick<DeskHolder, 'desksNow' | 'changeDesk'>;
/** One step as it can be taken back or made again: the operations that do so, and what the step was. */
export type DeskStep = { ops: DeskOp[]; title: string };
export type DeskHistory = { etag: string } & Record<Way, DeskStep[]>;
export type DeskHistories = {
  read(desk: string): Promise<DeskHistory | null>;
  keep(desk: string, history: DeskHistory): Promise<void>;
};

export type DeskDocumentState = {
  desk: Desk;
  /** Empty while the desk is not kept yet. */
  revision: string;
  busy: boolean;
  lastChange: { serial: number; how: 'done' | 'undone' | 'redone'; title: string } | null;
};

const ELSEWHERE = 'The desk was changed elsewhere. Your change was not made.';

export function createDeskDocument(id: string, store: DeskStore, histories: DeskHistories, page: Page) {
  let state: DeskDocumentState = {
    desk: emptyDesk(id),
    revision: '',
    busy: false,
    lastChange: null,
  };
  let history: Record<Way, DeskStep[]> = { undo: [], redo: [] },
    loaded = false,
    /** The history kept was not that of the desk read: the window that saved it may only just be keeping it. */
    awaited = false;
  const listeners = new Set<() => void>();
  const set = (next: Partial<DeskDocumentState>) => {
    state = { ...state, ...next };
    listeners.forEach(listener => listener());
  };
  const keep = () => void histories.keep(id, { etag: state.revision, ...history });

  /** Takes what is stored, with the history kept for exactly that. Nothing happens if it is what is held. */
  async function follow(): Promise<void> {
    if (state.busy) return;
    const before = state.revision;
    const { desks, damaged } = await store.desksNow();
    if (damaged.includes(id)) throw new Error('The desk cannot be read. It was left as it is.');
    const found = desks.find(({ desk }) => desk.id === id);
    const same = loaded && (found?.revision ?? '') === state.revision;
    // Again only while there is no step of its own, which what is read would replace.
    if (same && (!awaited || history.undo.length || history.redo.length)) return;
    const kept = await histories.read(id),
      matches = kept?.etag === (found?.revision ?? '');
    // What was done here meanwhile is newer than what was read, and so are its steps.
    if (state.busy || state.revision !== before || (same && !matches)) return;
    awaited = !matches;
    // One that is not kept has its history too: the step that left it bare can be taken back.
    history = matches ? { undo: kept.undo, redo: kept.redo } : { undo: [], redo: [] };
    loaded = true;
    set({
      desk: found?.desk ?? emptyDesk(id),
      revision: found?.revision ?? '',
      lastChange: null,
    });
  }
  const following = async () => {
    try {
      await follow();
      return true;
    } catch (cause) {
      page.set({ error: messageOf(cause) });
      return false;
    }
  };

  /** Saves one change and gives what takes it back, or why it was not saved. */
  async function save(ops: DeskOp[]): Promise<DeskOp[] | Exclude<Taken, 'done'>> {
    const change: DeskChange = { id: crypto.randomUUID(), desk: id, base: state.revision, ops };
    set({ busy: true });
    page.set({ error: '' });
    try {
      // Sent twice a change is made once, so one whose answer was lost is simply sent again.
      const answer = await store.changeDesk(change).catch(cause => {
        if (cause instanceof BackendError) throw cause;
        return store.changeDesk(change);
      });
      set({ desk: answer.desk, revision: answer.revision });
      return answer.back;
    } catch (cause) {
      const conflict = cause instanceof BackendError && cause.kind === 'conflict';
      set({ busy: false });
      await following();
      page.set({ error: conflict ? ELSEWHERE : messageOf(cause) });
      return isKind(cause, 'invalid') ? { refused: messageOf(cause) } : 'failed';
    } finally {
      set({ busy: false });
    }
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: following,
    follow: async () => void (await following()),
    ready: () => loaded,
    busy: () => state.busy,
    name: () => 'the desk',
    revision: () => state.revision,
    has: (way: Way) => history[way].length > 0,
    async obstacle(): Promise<string | null> {
      return (await following()) ? null : 'The desk cannot be read.';
    },
    async apply(ops: DeskOp[], title: string): Promise<boolean> {
      const back = await save(ops);
      if (!Array.isArray(back)) return false;
      history = { undo: [...history.undo.slice(1 - UNDO_STEPS), { ops: back, title }], redo: [] };
      keep();
      set({ lastChange: { serial: nextSerial(), how: 'done', title } });
      return true;
    },
    async step(way: Way): Promise<Taken> {
      const top = history[way].at(-1);
      if (!top) return 'failed';
      const back = await save(top.ops);
      if (!Array.isArray(back)) return back;
      const to = way === 'undo' ? 'redo' : 'undo';
      history = {
        ...history,
        [way]: history[way].slice(0, -1),
        [to]: [...history[to], { ops: back, title: top.title }],
      };
      keep();
      set({ lastChange: { serial: nextSerial(), how: way === 'undo' ? 'undone' : 'redone', title: top.title } });
      return 'done';
    },
    /** Lets go of the next step that way, which can never be taken. */
    drop(way: Way) {
      history = { ...history, [way]: history[way].slice(0, -1) };
      keep();
    },
    dismissLastChange: () => set({ lastChange: null }),
  };
}
export type DeskDocument = ReturnType<typeof createDeskDocument>;
