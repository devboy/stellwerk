import { useMemo, useRef, useState } from 'react';
import type { Project } from '../generated/contracts';
import type { Elsewhere } from '../client/desk/racks';
import { rackNameOf } from '../client/rackNames';
import type { CarryOptions } from '../client/edits/createEdits';
import type { TagEdit } from '../model/desk/cableTags';
import { whyNotNow } from '../model/edits/allowed';
import type { Edit, Outcome } from '../model/edits/list';
import { keyOf, rackOfDocument, type InView } from '../client/inView/inView';
import type { useProject } from '../client/useProject';
import type { Locked, RackInView, Workbench } from './api';
import { letsHistoryStep, type Shown } from '../model/marks';
import { useQueue } from './useQueue';
import { useEdits } from './studioEdits';
import { editNotice } from './editNotice';

/** A click whose turn never came; why has been said. */
const UNMADE: Outcome = { done: false, refused: 'Nothing was changed', why: 'unchanged' };

type Options = {
  /** Another state of the project that is only being looked at. */
  shown: Shown | null;
  stopShowing(): void;
  /** Takes away what is said at the foot; after a step it offers to take back what no longer is the latest. */
  dismiss(): void;
  /** Undo found nothing left to take back here; the last change was made there. */
  elsewhere(place: Elsewhere): void;
  /** Set while only some changes are possible. */
  locked: Locked | null;
  notify: Workbench['notify'];
};

/**
 * Who may change the project and when: changes and undo wait for their turn, belong to the project that was on the screen
 * when they were made, and are refused, saying why, while that is not possible.
 */
export function useEditing(
  store: ReturnType<typeof useProject>,
  { shown, stopShowing, locked, notify, dismiss, elsewhere }: Options,
) {
  const { busy, needsReload, hasRecovery, load, inView } = store;
  // The queue takes its next job when these change, so they change only with what they do.
  const queue = useQueue(
    useMemo(
      () => ({
        inView,
        commit: store.commit,
        changeDesk: store.changeDesk,
        changeBoth: store.changeBoth,
        changeTags: store.changeTags,
        changeTogether: store.changeTogether,
        upcoming: store.upcoming,
        undo: store.undo,
        redo: store.redo,
        lastElsewhere: store.lastElsewhere,
        open: store.open,
        openDesk: store.takeDesk,
      }),
      [
        inView,
        store.commit,
        store.changeDesk,
        store.changeBoth,
        store.changeTags,
        store.changeTogether,
        store.upcoming,
        store.undo,
        store.redo,
        store.lastElsewhere,
        store.open,
        store.takeDesk,
      ],
    ),
    busy,
  );
  /** What is being opened. What is still on the screen belongs to the project before and can't be changed any more. */
  const [opening, setOpening] = useState<string | null>(null),
    opens = useRef<{ name: string } | null>(null);
  const settled = !needsReload && !hasRecovery && opening === null,
    canChange = settled && !shown;
  const edits = useEdits();
  /** What is being opened right now; one that still waits for its turn lets the edits before it go first. */
  const loading = useRef<string | null>(null);
  const whyNot = (name: string | null) =>
    whyNotNow({ opening: name, visit: !!shown?.visit, shown: !!shown, needsReload, recovering: hasRecovery });

  const refuse = () => {
    const text = whyNot(opens.current?.name ?? null)!;
    if (opens.current !== null) notify({ text });
    else if (shown?.visit) notify({ text, action: { label: 'Make it mine', run: shown.visit.keep } });
    else if (shown) notify({ text, action: { label: 'Back', run: stopShowing } });
    else
      notify({ text, tone: 'problem', action: needsReload ? { label: 'Reload', run: () => void load() } : undefined });
  };
  const refuseLocked = () => notify({ text: locked!.text, action: locked!.action });
  edits.gate.current = {
    mayChange() {
      const why = whyNot(loading.current);
      return why === null ? null : { refused: why, why: 'may-not' };
    },
    lock: () => locked,
  };
  const allows = (rack: string, before: Project | undefined, after: Project | undefined) =>
    locked?.rack !== rack || !before || !after || before === after || locked.allows(before, after);
  const here = keyOf(inView);

  type Operations = Pick<
    typeof store,
    | 'commit'
    | 'changeDesk'
    | 'changeBoth'
    | 'changeTags'
    | 'changeTogether'
    | 'upcoming'
    | 'undo'
    | 'redo'
    | 'lastElsewhere'
    | 'open'
  > & { inView: InView; openDesk: typeof store.takeDesk };
  /** An edit waits for its turn, and is not made once another project is open. */
  const inThisProject = (edit: (operations: Operations) => Promise<boolean>, madeIn = here) => {
    return queue(operations => {
      if (keyOf(operations.inView) === madeIn) return edit(operations);
      const { rack } = operations.inView;
      notify({
        text: `That change was not made, because ${rack === null ? 'another desk' : rackNameOf(rack)} is open now`,
        tone: 'problem',
      });
      return Promise.resolve(false);
    });
  };
  const changeIn = (madeIn: string, ...[work, lead, about]: Parameters<RackInView['change']>) => {
    if (!canChange || opens.current !== null) {
      refuse();
      return Promise.resolve(false);
    }
    return inThisProject(
      ({ commit }) =>
        commit(
          current => {
            const next = work(current);
            if (allows(madeIn, current, next)) return next;
            refuseLocked();
            return current;
          },
          lead,
          about,
        ),
      madeIn,
    );
  };
  const change: RackInView['change'] = (...asked) => changeIn(here, ...asked);
  /** An edit may be refused long after its click, so what is said then is that of the latest render. */
  const latest = useRef({ refuse, refuseLocked, changeIn });
  latest.current = { refuse, refuseLocked, changeIn };
  /** `change` for the rack in view: the same function for as long as that rack is, deciding as of the latest render. */
  const changeRack = useMemo(
    (): RackInView['change'] =>
      (...asked) =>
        latest.current.changeIn(here, ...asked),
    [here],
  );
  /**
   * The lock holds the modules of one rack; what the next step would change of it says whether it may be taken. With
   * `only` nothing but that step is taken back.
   */
  const step = (how: 'undo' | 'redo', only?: number | null): Promise<boolean> => {
    if (!settled || !letsHistoryStep(shown) || opens.current !== null) {
      refuse();
      return Promise.resolve(false);
    }
    shown?.giveWay?.();
    dismiss();
    return inThisProject(async operations => {
      if ((await operations.upcoming(how)).some(next => !allows(next.rack, next.now, next.then))) {
        refuseLocked();
        return false;
      }
      if (await (how === 'undo' ? operations.undo(only) : operations.redo())) return true;
      const place = how === 'undo' && only === undefined ? await operations.lastElsewhere() : null;
      if (place) elsewhere(place);
      return false;
    });
  };

  /** A change of the desk, or of the desk and the rack at once; it waits for its turn like any other. */
  const changeDesk = (work: (operations: Operations) => Promise<boolean>) => {
    if (canChange && opens.current === null) return inThisProject(work);
    refuse();
    return Promise.resolve(false);
  };

  /** A click as an edit, with the turn and the notices of any change. */
  const carryOut = (edit: Edit, options?: CarryOptions): Promise<Outcome> => {
    if (!canChange || opens.current !== null) {
      refuse();
      return Promise.resolve(UNMADE);
    }
    let outcome = UNMADE;
    return inThisProject(async () => {
      outcome = await edits.carryOut(edit, options);
      if (outcome.done) return true;
      if (outcome.why === 'may-not') latest.current.refuse();
      else if (outcome.why === 'rack-locked') latest.current.refuseLocked();
      else {
        const notice = editNotice(outcome);
        if (notice) notify(notice);
      }
      return false;
    }).then(() => outcome);
  };

  /** Takes something else into view once the edits before it have had their turn; `name` says what. */
  const openInTurn = (name: string, take: (operations: Operations) => Promise<boolean>) => {
    const request = (opens.current = { name });
    setOpening(name);
    return queue(async operations => {
      // Only the last one asked for is opened.
      if (opens.current !== request) return false;
      loading.current = name;
      const opened = await take(operations).finally(() => (loading.current = null));
      if (opens.current === request) setOpening((opens.current = null));
      return opened;
    });
  };

  return {
    canChange,
    carryOut,
    change,
    changeRack,
    changeDesk,
    /** A change of tags reaches the cables of the rack and those of its desk alike. */
    changeTags: (edit: TagEdit, title?: string) => changeDesk(operations => operations.changeTags(edit, title)),
    refuse,
    /** Set while the modules of the rack at hand have to stay where they are; it says why. */
    refuseLocked: locked?.rack === here ? refuseLocked : null,
    undo: () => void step('undo'),
    undoStep: (only: number | null) => step('undo', only),
    redo: () => void step('redo'),
    open: (next: RackInView['document']) => openInTurn(rackNameOf(rackOfDocument(next)), ({ open }) => open(next)),
    openDesk: (desk: string) => openInTurn('another desk', ({ openDesk }) => openDesk(desk)),
  };
}
