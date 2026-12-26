import { useEffect, useState } from 'react';
import type { Project } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import type { Shown } from '../../model/marks';

export type Scenery = {
  /** What the rack shows instead of the open version. Keep its identity while it is the same. */
  shown?: Shown | null;
  light: Parameters<Workbench['light']>[0];
  /** The cables that stand in the light. Left out, it is up to the rack. */
  cables?: readonly string[] | null;
  /** Moves the whole rack into the part of the picture that the words leave free, and back when they go. */
  whole?: boolean;
};

/** What the rack shows behind the words, for as long as they are there. */
export function useScenery(
  { show, light: cast, showCables, camera }: Workbench,
  isOpen: boolean,
  { shown = null, light, cables = null, whole = false }: Scenery,
) {
  const lightKey = JSON.stringify(light),
    cableKey = cables?.join() ?? null;
  useEffect(() => {
    if (!isOpen || !whole) return;
    camera({ to: 'rack' });
    return () => camera({ to: 'refit' });
  }, [isOpen]);
  useEffect(() => {
    if (isOpen) show(shown);
  }, [isOpen, shown]);
  useEffect(() => {
    if (isOpen) cast(light);
  }, [isOpen, lightKey]);
  useEffect(() => {
    if (isOpen) showCables(cables && new Set(cables));
  }, [isOpen, cableKey]);
  useEffect(() => {
    if (isOpen)
      return () => {
        show(null);
        cast(null);
        showCables(null);
      };
  }, [isOpen]);
}

const REST_MS = 220;

export const allCables = ({ patch: { connections } }: Project) => connections.map(({ id }) => id);

/** A choice once it has rested for a moment, so that crossing a list doesn't rebuild the rack for every row. No choice counts at once. */
export function useRested<Value>(value: Value | null): Value | null {
  const [rested, setRested] = useState<Value | null>(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setRested(value), REST_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return value === null ? null : rested;
}
