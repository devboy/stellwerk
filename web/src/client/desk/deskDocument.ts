/**
 * A desk as a document: what stands on it, saved change by change, with its own undo, which makes the opposite change
 * that each save answered with. It knows no view.
 */
import { BackendError } from '../../backend/errors.ts';
import {
  DESK_FORMAT,
  type ChangedDesk,
  type Desk,
  type DeskChange,
  type DeskList,
  type DeskOp,
} from '../../generated/contracts.ts';
import { nextSerial } from '../session/history.ts';
import { messageOf } from '../session/store.ts';
import type { Page } from '../session/page.ts';
import type { Way } from './journal.ts';

export type DeskStore = {
  loadDesks(): Promise<DeskList>;
  changeDesk(change: DeskChange): Promise<ChangedDesk>;
};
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

const HISTORY_LIMIT = 60;
const ELSEWHERE = 'The desk was changed elsewhere. Your change was not made.';

export function createDeskDocument(id: string, store: DeskStore, histories: DeskHistories, page: Page) {
  let state: DeskDocumentState = {
    desk: { format: DESK_FORMAT, id, things: [], cables: [] },
    revision: '',
    busy: false,
    lastChange: null,
  };
  let history: Record<Way, DeskStep[]> = { undo: [], redo: [] },
    loaded = false;
  const listeners = new Set<() => void>();
  const set = (next: Partial<DeskDocumentState>) => {
    state = { ...state, ...next };
    listeners.forEach(listener => listener());
  };
  const keep = () => void histories.keep(id, { etag: state.revision, ...history });

  /** Takes what is stored, with the history kept for exactly that. Nothing happens if it is what is held. */
  async function follow(): Promise<void> {
    if (state.busy) return;
    const { desks, damaged } = await store.loadDesks();
    if (damaged.includes(id)) throw new Error('The desk cannot be read. It was left as it is.');
    const found = desks.find(({ desk }) => desk.id === id);
    if (loaded && (found?.revision ?? '') === state.revision) return;
    const kept = await histories.read(id);
    history = found && kept?.etag === found.revision ? { undo: kept.undo, redo: kept.redo } : { undo: [], redo: [] };
    loaded = true;
    set({
      desk: found?.desk ?? { format: DESK_FORMAT, id, things: [], cables: [] },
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

  /** Saves one change and gives what takes it back, or null. */
  async function save(ops: DeskOp[]): Promise<DeskOp[] | null> {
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
      return null;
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
    /** A change that is no step of its own: the desk coming into being. */
    async begin(ops: DeskOp[]): Promise<boolean> {
      return !!(await save(ops));
    },
    async apply(ops: DeskOp[], title: string): Promise<boolean> {
      const back = await save(ops);
      if (!back) return false;
      history = { undo: [...history.undo.slice(1 - HISTORY_LIMIT), { ops: back, title }], redo: [] };
      keep();
      set({ lastChange: { serial: nextSerial(), how: 'done', title } });
      return true;
    },
    async step(way: Way): Promise<boolean> {
      const top = history[way].at(-1);
      if (!top) return false;
      const back = await save(top.ops);
      if (!back) return false;
      const to = way === 'undo' ? 'redo' : 'undo';
      history = {
        ...history,
        [way]: history[way].slice(0, -1),
        [to]: [...history[to], { ops: back, title: top.title }],
      };
      keep();
      set({ lastChange: { serial: nextSerial(), how: way === 'undo' ? 'undone' : 'redone', title: top.title } });
      return true;
    },
    dismissLastChange: () => set({ lastChange: null }),
  };
}
export type DeskDocument = ReturnType<typeof createDeskDocument>;
