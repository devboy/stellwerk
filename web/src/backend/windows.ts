/** Several windows of this site work on the same racks. Each tells the others when it has changed something. */
import { wires, type OperationName } from '../generated/contracts.ts';
import type { AppBackend } from './index.ts';
import { SITE_CHANNEL } from './local/names.ts';

type Listener = () => void;
const here = new Set<Listener>(),
  elsewhere = new Set<Listener>();
let channel: BroadcastChannel | null = null;

function connected() {
  if (!channel) {
    channel = new BroadcastChannel(SITE_CHANNEL);
    channel.onmessage = () => elsewhere.forEach(listener => listener());
  }
  return channel;
}

const listen = (listeners: Set<Listener>) => (listener: Listener) => {
  connected();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
/** After something was changed in this window. */
export const onSavedHere = listen(here);
/** After something was changed in another window. */
export const onSavedElsewhere = listen(elsewhere);

/** The backend that tells of every change it has made. */
export function announcing(backend: AppBackend): AppBackend {
  const told = { ...backend } as Record<string, unknown>;
  for (const [name, wire] of Object.entries(wires) as [OperationName, (typeof wires)[OperationName]][]) {
    const operation = (backend as Record<string, unknown>)[name] as
      ((...args: unknown[]) => Promise<unknown>) | undefined;
    if (!wire.changes || !operation) continue;
    told[name] = async (...args: unknown[]) => {
      const answer = await operation(...args);
      connected().postMessage(name);
      here.forEach(listener => listener());
      return answer;
    };
  }
  return told as AppBackend;
}
