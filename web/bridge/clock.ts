/** What the bridge's limits need from time: something run once a time has passed, and a way to take it back. */

export type Cancel = () => void;

export type Clock = { after(ms: number, run: () => void): Cancel };

/** No timer of it keeps the process: only the agent's program and a connected page do. */
export const realClock: Clock = {
  after(ms, run) {
    const timer = setTimeout(run, ms).unref();
    return () => clearTimeout(timer);
  },
};
