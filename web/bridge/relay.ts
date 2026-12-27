/** Carries calls to the paired page: one at a time, in the order they came, each with an id and a time limit. */
import type { Outcome } from '../src/agent/wire/protocol.ts';
import type { Clock } from './clock.ts';
import { CANCELLED, CUT_BEFORE_SENDING, CUT_WHILE_WAITING, NO_ANSWER } from './words.ts';

/** Whose words came of a call: the page's, or the bridge's own when the call never got an answer. */
export type Answer = { from: 'page'; outcome: Outcome } | { from: 'bridge'; refused: string };

export type Relay = {
  call(name: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<Answer>;
  answer(id: number, outcome: Outcome): void;
  /** The page is gone: everything waiting is answered so, and nothing more is sent. */
  cut(): void;
};

type Send = (id: number, name: string, params: Record<string, unknown>) => void;

const refused = (sentence: string): Answer => ({ from: 'bridge', refused: sentence });

export function createRelay(clock: Clock, send: Send, timeoutMs: number): Relay {
  let last = 0;
  let gone = false;
  let queue: Promise<unknown> = Promise.resolve();
  let pending: { id: number; settle(answer: Answer): void } | undefined;

  const carry = (name: string, params: Record<string, unknown>, signal?: AbortSignal) => {
    if (gone) return refused(CUT_BEFORE_SENDING);
    if (signal?.aborted) return refused(CANCELLED);
    const id = ++last;
    const { promise, resolve } = Promise.withResolvers<Answer>();
    const stopTimer = clock.after(timeoutMs, () => pending?.settle(refused(NO_ANSWER)));
    pending = {
      id,
      settle(answer) {
        stopTimer();
        pending = undefined;
        resolve(answer);
      },
    };
    send(id, name, params);
    return promise;
  };

  return {
    call(name, params, signal) {
      const outcome = queue.then(() => carry(name, params, signal));
      queue = outcome.catch(() => {});
      return outcome;
    },
    answer(id, outcome) {
      // An answer that comes after its time limit has nobody left to tell.
      if (pending?.id === id) pending.settle({ from: 'page', outcome });
    },
    cut() {
      gone = true;
      pending?.settle(refused(CUT_WHILE_WAITING));
    },
  };
}
