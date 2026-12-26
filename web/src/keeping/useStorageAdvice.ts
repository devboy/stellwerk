import { useEffect, useRef, useState } from 'react';
import { backend } from '../backend';
import type { Condition } from '../backend/keeping';
import { onSavedHere } from '../backend/windows';
import { adviceOnChange, adviceOnVisit, howSafe, NO_WORK, type Advice, type Work } from './advice';

const WORK = 'stellwerk.work';
/** Set once this visit has heard that the browser deletes; a reload is the same visit. */
const TOLD = 'stellwerk.told';

const readWork = (): Work => {
  try {
    return { ...NO_WORK, ...(JSON.parse(window.localStorage.getItem(WORK) ?? '{}') as Partial<Work>) };
  } catch {
    return NO_WORK;
  }
};

/** Where the browser alone keeps the work: how safe it is, and what to say about that when. */
export function useStorageAdvice() {
  const keeping = backend().keeping;
  const [said, setSaid] = useState<Advice>(null),
    [condition, setCondition] = useState<Condition | null>(null),
    [work, setWork] = useState(readWork);
  const saidFull = useRef(false);

  const record = (change: (work: Work) => Partial<Work>) => {
    const before = readWork(),
      next = { ...before, ...change(before) };
    window.localStorage.setItem(WORK, JSON.stringify(next));
    setWork(next);
  };
  const look = async () => {
    const now = await keeping!.condition();
    setCondition(now);
    return now;
  };
  const say = (advice: Advice) => {
    if (!advice || (advice === 'full' && saidFull.current)) return;
    if (advice === 'full') saidFull.current = true;
    else record(() => ({ reminded: true }));
    if (advice === 'forgets') window.sessionStorage.setItem(TOLD, 'yes');
    setSaid(advice);
  };

  useEffect(() => {
    if (!keeping) return;
    void look()
      .then(now => say(adviceOnVisit(readWork(), now, !!window.sessionStorage.getItem(TOLD))))
      .catch(cause => console.warn(cause));
    // Another window of this browser counts in the same place.
    const elsewhere = ({ key }: StorageEvent) => key === WORK && setWork(readWork());
    window.addEventListener('storage', elsewhere);
    const unheard = onSavedHere(() => {
      const first = !readWork().saves;
      record(({ saves }) => ({ saves: saves + 1 }));
      void (async () => {
        // Asked right after the first change, when there is something to keep, unless that would interrupt.
        if (first && !keeping.asksAloud) await keeping.ask();
        const now = await look();
        say(adviceOnChange(readWork(), now));
      })().catch(cause => console.warn(cause));
    });
    return () => {
      unheard();
      window.removeEventListener('storage', elsewhere);
    };
  }, []);

  return {
    said,
    /** How safe the work is, for those who look. */
    line: condition ? howSafe(work, condition, Date.now()) : undefined,
    kept: condition?.kept ?? true,
    /** Set where the user can ask the browser to keep the work, and it has not promised to. */
    ask:
      keeping?.asksAloud && condition && !condition.kept
        ? async () => {
            const granted = await keeping.ask();
            await look();
            setSaid(null);
            return granted;
          }
        : undefined,
    dismiss: () => setSaid(null),
    /** Everything went into a file just now, so there is nothing left to remind of. */
    savedToFile() {
      record(({ saves }) => ({ reminded: true, file: { at: Date.now(), saves } }));
      setSaid(null);
    },
    /** What is here is what a file of that time holds. */
    openedFile(at: number) {
      record(({ saves }) => ({ file: { at, saves } }));
    },
  };
}
export type StorageAdvice = ReturnType<typeof useStorageAdvice>;
