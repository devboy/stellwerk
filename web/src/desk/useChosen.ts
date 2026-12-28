import { useEffect, useRef, useState } from 'react';
import { NOTHING } from '../model/selection.ts';
import type { useSelection } from '../workbench/useSelection.ts';

/** What is chosen on the desk. */
export type Chosen =
  | { on: 'thing'; thing: string }
  | { on: 'jack' | 'control'; thing: string; id: string }
  | { on: 'cable'; cable: string }
  | null;

/** One thing is chosen at a time, on the desk or in the rack; another rack starts with nothing. */
export function useChosen({ select, selection }: ReturnType<typeof useSelection>, rack: string | null) {
  const [chosen, setChosen] = useState<Chosen>(null),
    /** The thing whose rack is being brought to hand, which stays chosen there. */
    coming = useRef<string | null>(null);
  useEffect(() => {
    if (selection.kind !== 'nothing') setChosen(null);
  }, [selection]);
  useEffect(() => {
    const kept = coming.current;
    coming.current = null;
    setChosen(current => (current?.on === 'thing' && current.thing === kept ? current : null));
  }, [rack]);
  return {
    chosen,
    choose(next: Chosen) {
      select(NOTHING);
      setChosen(next);
    },
    /** Chooses a rack that is about to be taken to hand. */
    chooseComing(thing: string) {
      coming.current = thing;
      select(NOTHING);
      setChosen({ on: 'thing', thing });
    },
  };
}
