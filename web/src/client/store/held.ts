/** How everything the store keeps is read, whatever it is. */
export type Held<Value> = {
  /** Null until it is read, or if it cannot be. */
  value: Value | null;
  /** Which state of the stored document the value is; empty while there is none. */
  revision: string;
  /** Why it could not be read the last time, or null. */
  trouble: string | null;
};

export type Reading<Value> = {
  /** The same object until something in it changes. */
  held(): Held<Value>;
  /** Calls `run` after every change, until the returned function is called. */
  subscribe(run: () => void): () => void;
};

/** Calls `look` whenever what is stored may have changed, until the returned function is called. */
export type News = (look: () => void) => () => void;
