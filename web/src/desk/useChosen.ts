import { useEffect, useState } from 'react';
import { NOTHING } from '../model/selection.ts';
import type { useSelection } from '../workbench/useSelection.ts';

/** What is chosen on the desk. */
export type Chosen =
  | { on: 'thing'; thing: string }
  | { on: 'jack' | 'control'; thing: string; id: string }
  | { on: 'cable'; cable: string }
  | null;

/** One thing is chosen at a time, on the desk or in the rack; another rack starts with nothing. */
export function useChosen({ select, selection }: ReturnType<typeof useSelection>, rack: string) {
  const [chosen, setChosen] = useState<Chosen>(null);
  useEffect(() => {
    if (selection.kind !== 'nothing') setChosen(null);
  }, [selection]);
  useEffect(() => setChosen(null), [rack]);
  return {
    chosen,
    choose(next: Chosen) {
      select(NOTHING);
      setChosen(next);
    },
  };
}
