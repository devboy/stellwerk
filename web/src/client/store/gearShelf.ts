/** The shipped gear, held once for everybody. It never changes while a page is open, so it is loaded only once. */
import { untilAnswered } from '../../backend/retrying.ts';
import type { Backend, Gear } from '../../generated/contracts.ts';
import { messageOf } from '../../loading/parts.ts';
import type { Reading } from './held.ts';
import { createHolder } from './holder.ts';

export type GearOperations = Pick<Backend, 'loadGear'>;

export type GearShelf = Reading<readonly Gear[]> & {
  /** The gear, asked for now if it is not held. Rejects if it could not be had this time. */
  ask(): Promise<readonly Gear[]>;
  /** The gear, once it is here: asked for as often as it takes. */
  wait(): Promise<readonly Gear[]>;
};

export function createGearShelf(operations: GearOperations): GearShelf {
  let asking: Promise<readonly Gear[]> | null = null,
    waiting: Promise<readonly Gear[]> | null = null;
  const { held, subscribe, hold } = createHolder<readonly Gear[]>(() => {
    void wait();
    return () => {};
  });
  const load = async () => {
    try {
      const { gear } = await operations.loadGear();
      hold({ value: gear, revision: '', trouble: null });
      return gear;
    } catch (cause) {
      hold({ value: null, revision: '', trouble: messageOf(cause) });
      throw cause;
    } finally {
      asking = null;
    }
  };
  /** Those who ask while it is on its way share the one request. */
  const ask = () => {
    const { value } = held();
    return value ? Promise.resolve(value) : (asking ??= load());
  };
  const wait = () => (waiting ??= untilAnswered(ask, { onTrouble: console.warn }));
  return { held, subscribe, ask, wait };
}
