/**
 * All kept desks, held once for everybody, each with its revision, and the ids of those that are damaged. Reads and
 * changes run one after another, so that what is held never goes back to before a change. They are read when somebody
 * wants them and again on news. The document of an open desk stays the truth about that desk.
 */
import type { Backend, ChangedDesk, Desk, DeskChange, DeskList } from '../../generated/contracts.ts';
import { messageOf } from '../../loading/parts.ts';
import { deskOps } from '../../model/desk/arrival.ts';
import { emptyDesk } from '../../model/desk/ownDesk.ts';
import type { News, Reading } from './held.ts';
import { createHolder, UNREAD } from './holder.ts';

export type DeskOperations = Pick<Backend, 'loadDesks' | 'changeDesk'>;

export type DeskHolder = Reading<DeskList> & {
  /** The desks as stored at this moment, for whoever acts on them. Rejects if they cannot be read. */
  desksNow(): Promise<DeskList>;
  /** Saves one change of a desk and holds what it has become. */
  changeDesk(change: DeskChange): Promise<ChangedDesk>;
  /** Brings in a whole desk under an id that is not kept yet. Rejects, and writes nothing, if one is. */
  bringDesk(desk: Desk): Promise<void>;
};

export function createDeskHolder(operations: DeskOperations, news: News): DeskHolder {
  let turn: Promise<unknown> = Promise.resolve(),
    /** The read that has not started yet; whoever asks until it does is answered by it. */
    waiting: Promise<DeskList> | null = null;
  const { held, subscribe, hold } = createHolder<DeskList>(() => {
    const look = () => void desksNow().catch(() => undefined),
      unheard = news(look);
    // Desks that could not be read the last time are simply unread again.
    if (!held().value) hold(UNREAD);
    look();
    return unheard;
  });
  const inTurn = <Result>(work: () => Promise<Result>): Promise<Result> => {
    const result = turn.then(work);
    turn = result.catch(() => undefined);
    return result;
  };

  const take = (list: DeskList) => {
    const revision = JSON.stringify([list.desks.map(state => [state.desk.id, state.revision]), list.damaged]),
      before = held();
    hold({ value: before.value && before.revision === revision ? before.value : list, revision, trouble: null });
  };
  const desksNow = () =>
    (waiting ??= inTurn(async () => {
      waiting = null;
      try {
        const list = await operations.loadDesks();
        take(list);
        return list;
      } catch (cause) {
        hold({ ...held(), trouble: messageOf(cause) });
        throw cause;
      }
    }));
  const changeDesk = (change: DeskChange) =>
    inTurn(async () => {
      const answer = await operations.changeDesk(change),
        list = held().value;
      if (list) {
        const others = list.desks.filter(({ desk }) => desk.id !== change.desk),
          // A desk left bare is not kept.
          desks = answer.revision ? [...others, { desk: answer.desk, revision: answer.revision }] : others;
        take({ desks, damaged: list.damaged });
      }
      return answer;
    });

  return {
    held,
    subscribe,
    desksNow,
    changeDesk,
    bringDesk: async desk => {
      // No base: the core refuses it if a desk is kept under this id.
      const ops = deskOps(emptyDesk(desk.id), desk);
      await changeDesk({ id: crypto.randomUUID(), desk: desk.id, base: '', ops });
    },
  };
}
