/** What is held of one kept thing, and who is told when that changes. */
import type { Held, Reading } from './held.ts';

export type Holder<Value> = Reading<Value> & {
  /** Holds what is now known and tells the readers, unless nothing in it is another. */
  hold(next: Held<Value>): void;
};

/** `watch` is called when the first reader comes, and what it returns when the last one is gone. */
export function createHolder<Value>(watch: () => () => void): Holder<Value> {
  let held: Held<Value> = { value: null, revision: '', trouble: null },
    unwatch = () => {};
  const readers = new Set<() => void>();
  return {
    held: () => held,
    hold(next) {
      if (next.value === held.value && next.revision === held.revision && next.trouble === held.trouble) return;
      held = next;
      readers.forEach(run => run());
    },
    subscribe(run) {
      readers.add(run);
      if (readers.size === 1) unwatch = watch();
      return () => {
        if (readers.delete(run) && !readers.size) unwatch();
      };
    },
  };
}
