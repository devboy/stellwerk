import { useCallback, useEffect, useReducer, useRef } from 'react';

/**
 * Runs jobs one after another, each on top of what the one before has saved. Leaving a field saves it, and the click that
 * left it may well be the next change; it must neither be refused nor land in another project that was opened meanwhile.
 * `operations` are those of the latest render, so a job always sees the project as it is when its turn comes.
 */
export function useQueue<Operations>(operations: Operations, busy: boolean) {
  type Job = { work(operations: Operations): Promise<boolean>; done(result: boolean): void };
  const jobs = useRef<Job[]>([]);
  const [turn, nextTurn] = useReducer((count: number) => count + 1, 0),
    running = useRef(false);
  useEffect(() => {
    // Not every job makes the project busy, as a change of the desk doesn't.
    if (busy || running.current) return;
    const job = jobs.current.shift();
    if (!job) return;
    running.current = true;
    void job
      .work(operations)
      .then(job.done)
      .finally(() => {
        running.current = false;
        nextTurn();
      });
  }, [busy, operations, turn]);
  return useCallback(
    (work: Job['work']) =>
      new Promise<boolean>(done => {
        jobs.current.push({ work, done });
        nextTurn();
      }),
    [],
  );
}
