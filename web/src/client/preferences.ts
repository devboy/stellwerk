import { useCallback, useSyncExternalStore } from 'react';

const values = new Map<string, unknown>(),
  listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function read<Value>(key: string, initial: Value): Value {
  if (!values.has(key)) {
    try {
      const stored = window.localStorage.getItem(`stellwerk.${key}`);
      values.set(key, stored === null ? initial : JSON.parse(stored));
    } catch {
      values.set(key, initial);
    }
  }
  return values.get(key) as Value;
}

function keep<Value>(key: string, next: Value) {
  values.set(key, next);
  window.localStorage.setItem(`stellwerk.${key}`, JSON.stringify(next));
  listeners.forEach(listener => listener());
}

/** The same choice as `usePreference` has, for what is not drawn. */
export const changePreference = <Value>(key: string, initial: Value, change: (now: Value) => Value) =>
  keep(key, change(read(key, initial)));

/** A choice that survives a reload of the page. Everyone who uses the same key sees the same value. */
export function usePreference<Value>(key: string, initial: Value): [Value, (next: Value) => void] {
  const value = useSyncExternalStore(subscribe, () => read(key, initial));
  const choose = useCallback((next: Value) => keep(key, next), [key]);
  return [value, choose];
}
