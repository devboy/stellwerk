import { missed } from '../loading/parts.ts';
import type { TexelReply, TexelRequest, Texels } from './texelWorker.ts';

/** Downloads and decodes images away from the main thread. */
export type TexelLoader = {
  load(request: Omit<TexelRequest, 'id'>): Promise<Texels>;
  dispose(): void;
};

/** Workers keep failing to start, as they do when their build is no longer on the server. */
export type TexelLoaderOptions = { onUnavailable(): void };

// Each decodes one image at a time, so this is also how many are decoded at once.
const WORKERS = Math.min(4, Math.max(2, navigator.hardwareConcurrency - 2));
/** More failures than a moment without network explains: every worker has been started anew a few times. */
const UNAVAILABLE_AFTER = WORKERS * 3;

export function createTexelLoader({ onUnavailable }: TexelLoaderOptions): TexelLoader {
  type Waiting = { slot: number; resolve(texels: Texels): void; reject(error: Error): void };
  const waiting = new Map<number, Waiting>();
  const workers: (Worker | undefined)[] = [];
  let next = 0,
    failures = 0;
  const start = (slot: number) => {
    const worker = new Worker(new URL('./texelWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<TexelReply>) => {
      failures = 0;
      const request = waiting.get(data.id);
      waiting.delete(data.id);
      if ('error' in data) request?.reject(new Error(data.error));
      else request?.resolve(data.texels);
    };
    // Nothing this one was asked for will ever arrive. The next request of its turn starts another.
    worker.onerror = event => {
      event.preventDefault();
      missed(event.message);
      worker.terminate();
      workers[slot] = undefined;
      for (const [id, request] of waiting) {
        if (request.slot !== slot) continue;
        waiting.delete(id);
        request.reject(new Error('image worker failed'));
      }
      if (++failures === UNAVAILABLE_AFTER) onUnavailable();
    };
    return worker;
  };
  return {
    load(request) {
      const id = next++,
        slot = id % WORKERS;
      const worker = (workers[slot] ??= start(slot));
      return new Promise((resolve, reject) => {
        waiting.set(id, { slot, resolve, reject });
        worker.postMessage({ ...request, id } satisfies TexelRequest);
      });
    },
    dispose() {
      waiting.clear();
      workers.forEach(worker => worker?.terminate());
    },
  };
}
