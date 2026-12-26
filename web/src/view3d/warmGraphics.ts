let warmed: Promise<void> | undefined;

/**
 * The first WebGL context a browser makes on a computer takes seconds, while the driver builds shaders of its own, and
 * nothing on the page moves meanwhile. A worker makes one first, beside the page; the page's own then comes at once.
 */
export function warmGraphics(): Promise<void> {
  return (warmed ??= new Promise(done => {
    const worker = new Worker(new URL('./contextWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = worker.onerror = () => {
      worker.terminate();
      done();
    };
  }));
}
