/** The worker as the page sees it. */
import { missed } from '../../loading/parts.ts';
import type { OperationName } from '../../generated/contracts.ts';
import { BackendError } from '../errors.ts';
import type { FromWorker, ToWorker } from './worker.ts';

export function workerClient(base: URL) {
  const waiting = new Map<number, { resolve(answer: unknown): void; reject(error: Error): void }>();
  let worker: Worker | null = null,
    next = 0;
  const stop = () => {
    worker?.terminate();
    worker = null;
    waiting.forEach(({ reject }) =>
      reject(
        new BackendError({
          kind: 'storage',
          error: 'The part that checks and saves stopped. Reload to try again.',
        }),
      ),
    );
    waiting.clear();
  };
  const start = () => {
    if (worker) return worker;
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      const call = waiting.get(data.id);
      waiting.delete(data.id);
      if ('error' in data) call?.reject(new BackendError(data.error));
      else call?.resolve(data.answer);
    };
    worker.onerror = event => {
      missed(event.message);
      stop();
    };
    worker.postMessage({ base: base.href } satisfies ToWorker);
    return worker;
  };
  return {
    /** Loads the core and these modules, so that the first change does not wait for them. */
    warm: (modules: readonly string[]) => start().postMessage({ warm: modules } satisfies ToWorker),
    ask(operation: OperationName, request: object): Promise<unknown> {
      const id = next++,
        running = start();
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        running.postMessage({ id, operation, request } satisfies ToWorker);
      });
    },
  };
}
