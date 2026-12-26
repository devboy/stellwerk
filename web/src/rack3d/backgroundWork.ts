/** Hands the main thread back between pieces of a long job, so that input and painting are never held up for long. */
export type Breather = {
  /** Several jobs may pause at once; each is woken on its own. */
  pause(): Promise<void>;
  /** Ends every pause, now and from here on, so that no job is left waiting. */
  stop(): void;
};

const SLICE_MS = 12;

/** While nobody waits for the result, pieces run only when the browser has nothing better to do. */
export function createBreather(urgent: () => boolean): Breather {
  const channel = new MessageChannel();
  const sleeping = new Map<number, () => void>();
  let next = 0,
    sliceEnds = 0,
    stopped = false;
  const wake = (id: number) => {
    const resume = sleeping.get(id);
    sleeping.delete(id);
    resume?.();
  };
  channel.port1.onmessage = ({ data }: MessageEvent<number>) => wake(data);
  return {
    pause() {
      if (stopped || performance.now() < sliceEnds) return Promise.resolve();
      return new Promise(resolve => {
        const id = next++;
        sleeping.set(id, () => {
          sliceEnds = performance.now() + SLICE_MS;
          resolve();
        });
        if (!urgent() && 'requestIdleCallback' in window) requestIdleCallback(() => wake(id), { timeout: 80 });
        else channel.port2.postMessage(id);
      });
    },
    stop() {
      stopped = true;
      for (const id of [...sleeping.keys()]) wake(id);
      channel.port1.close();
    },
  };
}

/** A job in pieces. What it yields is waited for before it goes on. */
export type Pieces<Result> = Generator<Promise<void> | void, Result>;

/** Runs a job to its end, pausing wherever it yields. `onPiece` hears of each piece that is done. */
export async function runInPieces<Result>(
  job: Pieces<Result>,
  breather: Breather,
  stopped: () => boolean,
  onPiece?: () => void,
): Promise<Result | undefined> {
  while (!stopped()) {
    const step = job.next();
    if (step.done) return step.value;
    await step.value;
    onPiece?.();
    await breather.pause();
  }
  return undefined;
}

/** Runs the same kind of job without pausing. */
export function runAtOnce(job: Generator<void, void>) {
  while (!job.next().done);
}
