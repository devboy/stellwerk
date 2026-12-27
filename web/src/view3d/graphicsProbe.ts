import type { GraphicsSignals } from './machine';

let probed: Promise<GraphicsSignals | null> | undefined;

/**
 * The first WebGL context a browser makes on a computer takes seconds, while the driver builds shaders of its own, and
 * nothing on the page moves meanwhile. A worker makes one first, beside the page; the page's own then comes at once.
 * It also tries the context out. Null where a worker can't tell.
 */
export function probeGraphics(): Promise<GraphicsSignals | null> {
  return (probed ??= new Promise(done => {
    const worker = new Worker(new URL('./contextWorker.ts', import.meta.url), { type: 'module' });
    const end = (signals: GraphicsSignals | null) => {
      worker.terminate();
      done(signals);
    };
    worker.onmessage = ({ data }: MessageEvent<GraphicsSignals>) => end(data);
    worker.onerror = () => end(null);
  }));
}
