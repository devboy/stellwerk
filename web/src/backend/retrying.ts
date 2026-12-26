/** A request that failed is made again: how long to wait is decided here, for every kind of request. */

/** The wait after the first failure, the second, and so on; the last one is repeated. */
const WAITS_MS = [1_000, 3_000, 10_000, 30_000];

/** Calls `again` once the wait after this many failures is over, or as soon as the network is back. Returns how to call that off. */
export function afterFailure(failures: number, again: () => void): () => void {
  const cancel = () => {
    clearTimeout(timer);
    globalThis.removeEventListener?.('online', run);
  };
  const run = () => {
    cancel();
    again();
  };
  const timer = setTimeout(run, WAITS_MS[Math.min(failures, WAITS_MS.length) - 1]);
  globalThis.addEventListener?.('online', run);
  return cancel;
}

export type Insisting = {
  /** Gives up, and the promise never settles. */
  signal?: AbortSignal;
  /** Hears of the first failure, so that nobody has to wait for an answer that may take a while. */
  onTrouble?(error: unknown): void;
};

/** Asks until it is answered. */
export function untilAnswered<Answer>(ask: () => Promise<Answer>, { signal, onTrouble }: Insisting = {}) {
  return new Promise<Answer>(resolve => {
    if (signal?.aborted) return;
    let failures = 0,
      cancel: (() => void) | undefined;
    const giveUp = () => cancel?.();
    signal?.addEventListener('abort', giveUp);
    const attempt = () =>
      ask().then(
        answer => {
          signal?.removeEventListener('abort', giveUp);
          if (!signal?.aborted) resolve(answer);
        },
        error => {
          if (signal?.aborted) return;
          failures += 1;
          if (failures === 1) onTrouble?.(error);
          cancel = afterFailure(failures, attempt);
        },
      );
    void attempt();
  });
}
