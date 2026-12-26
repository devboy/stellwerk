import { useEffect, useRef, useState } from 'react';
import { backend } from '../backend';
import { onSavedHere } from '../backend/windows';
import { advice, NO_WORK, type Work } from './advice';

const WORK = 'stellwerk.work';

const readWork = (): Work => {
  try {
    return { ...NO_WORK, ...(JSON.parse(window.localStorage.getItem(WORK) ?? '{}') as Partial<Work>) };
  } catch {
    return NO_WORK;
  }
};
const keepWork = (work: Work) => window.localStorage.setItem(WORK, JSON.stringify(work));

/** Where the browser alone keeps the work: what to say about that, counted by what is saved. */
export function useStorageAdvice() {
  const [said, setSaid] = useState<'full' | 'remind' | null>(null),
    [kept, setKept] = useState(true);
  const saidFull = useRef(false);
  useEffect(() => {
    const keeping = backend().keeping;
    if (!keeping) return;
    return onSavedHere(() => {
      const work = readWork();
      keepWork({ ...work, saves: work.saves + 1 });
      void (async () => {
        // Asked right after the first change, when there is something to keep and the user has just acted.
        if (!work.saves) await keeping.ask();
        const condition = await keeping.condition(),
          next = advice(readWork(), condition);
        if (next === 'full' && saidFull.current) return;
        saidFull.current ||= next === 'full';
        if (next === 'remind') keepWork({ ...readWork(), reminded: true });
        if (next) {
          setKept(condition.kept);
          setSaid(next);
        }
      })().catch(cause => console.warn(cause));
    });
  }, []);
  return {
    said,
    kept,
    dismiss: () => setSaid(null),
    /** Everything is in a file, so there is nothing left to remind of. */
    savedToFile() {
      keepWork({ ...readWork(), reminded: true });
      setSaid(null);
    },
  };
}
export type StorageAdvice = ReturnType<typeof useStorageAdvice>;
