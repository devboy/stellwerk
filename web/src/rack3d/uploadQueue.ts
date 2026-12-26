/** Work for the GPU in pieces small enough to fit several into a frame. */
export type UploadSteps = Iterator<void, void>;

/** Hands data to the GPU a little at a time, so that no single frame pays for much of it. */
export type UploadQueue = {
  /** `done` runs once drawing with the result costs nothing extra. While `urgent` says so, it goes ahead of all that is not. */
  add(steps: UploadSteps, done?: () => void, urgent?: () => boolean): void;
  /** Runs at least one step, then more while time is left; `onlyUrgent` leaves all others for later. Returns whether some are still waiting. */
  flush(budgetMs: number, onlyUrgent?: boolean): boolean;
  /** Whether something that waits is urgent. */
  urgent(): boolean;
};

export type UploadOptions = {
  /** Something was added, so a flush is due. */
  wake(): void;
  clock?: () => number;
};

export function createUploadQueue({ wake, clock = () => performance.now() }: UploadOptions): UploadQueue {
  const waiting: { steps: UploadSteps; done?: () => void; urgent?: () => boolean }[] = [];
  return {
    urgent: () => waiting.some(({ urgent }) => urgent?.()),
    add(steps, done, urgent) {
      waiting.push({ steps, done, urgent });
      wake();
    },
    flush(budgetMs, onlyUrgent = false) {
      const until = clock() + budgetMs;
      while (waiting.length) {
        const ahead = waiting.findIndex(({ urgent }) => urgent?.()),
          index = ahead < 0 && !onlyUrgent ? 0 : ahead,
          next = waiting[index];
        if (!next) break;
        if (next.steps.next().done) {
          waiting.splice(index, 1);
          next.done?.();
        }
        if (clock() >= until) break;
      }
      return waiting.length > 0;
    },
  };
}
