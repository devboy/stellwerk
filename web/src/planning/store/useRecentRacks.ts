import { useEffect, useState } from 'react';

const KEY = 'stellwerk.recentRacks';

const read = (): readonly string[] => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter(id => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

/** The racks that were open lately in this browser, the last one first. */
export function useRecentRacks(open: string | null): readonly string[] {
  const [recent, setRecent] = useState(read);
  useEffect(() => {
    if (open === null) return;
    const next = [open, ...read().filter(id => id !== open)].slice(0, 12);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Without a place to keep it, the order of the list will do.
    }
    setRecent(next);
  }, [open]);
  return recent;
}
