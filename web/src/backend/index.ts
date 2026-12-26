import type { Backend } from '../generated/contracts.ts';
import { httpBackend } from './http.ts';
import type { Keeping } from './keeping.ts';
import { announcing } from './windows.ts';

export type AppBackend = Backend & { /** There if the data is only kept in this browser. */ keeping?: Keeping };

let current: AppBackend = announcing(httpBackend());

/** Everything the app needs from outside. */
export const backend = () => current;
/** Chooses another backend. Only the start of the app does this, before anything is asked. */
export function setBackend(next: AppBackend) {
  current = announcing(next);
}
