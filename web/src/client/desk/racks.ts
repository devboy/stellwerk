/** The racks that are open, as one thing: the state of the one at hand, and what can be done with it. */
import type { ModuleChoice, Project } from '../../generated/contracts';
import { RACK_ID } from '../../planning/model/workspace.ts';
import {
  createSession,
  START,
  type About,
  type Change,
  type Document,
  type Histories,
  type Racks,
  type SessionState,
} from '../session.ts';
import { createPage, type PageState } from '../session/page.ts';
import { createHub } from './hub.ts';

/** How many racks stay open beside the one at hand, with their histories in memory. */
const WARM = 4;

export function createRacks(racks: Racks, histories: Histories) {
  const page = createPage();
  const hub = createHub({
    create: id => createSession(id === RACK_ID ? undefined : id, racks, histories, page),
    warm: WARM,
    refuse: error => page.set({ error }),
    trouble: () => page.state().error,
  });
  /** The rack that was asked for last, for another try if none could be opened yet. */
  let wanted: Document | null = null;
  const take = (document: Document | null) => {
    wanted = document;
    return hub.take(document?.rack ?? RACK_ID, session => session.take(document));
  };

  let shown: { session: SessionState | null; page: PageState; opening: boolean; state: SessionState } | null = null;
  const state = (): SessionState => {
    const session = hub.atHand()?.state() ?? null,
      opening = hub.opening(),
      common = page.state();
    if (shown?.session !== session || shown.opening !== opening || shown.page !== common) {
      const own = session ?? { ...START, ...common };
      shown = { session, opening, page: common, state: { ...own, busy: own.busy || opening } };
    }
    return shown.state;
  };

  return {
    state,
    subscribe(listener: () => void) {
      const unheard = [hub.subscribe(listener), page.subscribe(listener)];
      return () => unheard.forEach(stop => stop());
    },
    take,
    /** Reads the rack at hand again. */
    reload: () => hub.atHand()?.load() ?? take(wanted?.rack ? wanted : null),
    follow: hub.follow,
    commit: (change: Change, lead?: ReadonlySet<string>, named?: Omit<About, 'lead'>) =>
      hub.make(session => session.commit(change, lead, named)),
    applyBundle: (bundle: File, choices: ModuleChoice[], target: Project, matches: (stored: Project) => boolean) =>
      hub.make(session => session.applyBundle(bundle, choices, target, matches)),
    undo: () => hub.step('undo'),
    redo: () => hub.step('redo'),
    discardRecovery: () => page.set({ recoveryDraft: null, recoveryImportFile: null, recoveryFrom: null, error: '' }),
    dismissError: () => page.set({ error: '' }),
    dismissLastChange: () => hub.atHand()?.dismissLastChange(),
  };
}
