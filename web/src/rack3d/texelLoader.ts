import type { TexelReply, TexelRequest, Texels } from './texelWorker.ts';

/** Downloads and decodes images away from the main thread. */
export type TexelLoader = {
  load(request: Omit<TexelRequest, 'id'>): Promise<Texels>;
  dispose(): void;
};

/** The worker belongs to a build that is no longer on the server. */
export type TexelLoaderOptions = { onUnavailable(): void };

// Each decodes one image at a time, so this is also how many are decoded at once.
const WORKERS = Math.min(4, Math.max(2, navigator.hardwareConcurrency - 2));

export function createTexelLoader({ onUnavailable }: TexelLoaderOptions): TexelLoader {
  const waiting = new Map<number, { resolve(texels: Texels): void; reject(error: Error): void }>();
  const workers: Worker[] = [];
  let next = 0;
  const start = () => {
    const worker = new Worker(new URL('./texelWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<TexelReply>) => {
      const request = waiting.get(data.id);
      waiting.delete(data.id);
      if ('error' in data) request?.reject(new Error(data.error));
      else request?.resolve(data.texels);
    };
    // The worker script itself did not load; nothing it was asked for will ever arrive.
    worker.onerror = event => {
      event.preventDefault();
      waiting.forEach(({ reject }) => reject(new Error('image worker failed to start')));
      waiting.clear();
      onUnavailable();
    };
    return worker;
  };
  return {
    load(request) {
      const id = next++;
      const worker = (workers[id % WORKERS] ??= start());
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        worker.postMessage({ ...request, id } satisfies TexelRequest);
      });
    },
    dispose() {
      waiting.clear();
      workers.forEach(worker => worker.terminate());
    },
  };
}
