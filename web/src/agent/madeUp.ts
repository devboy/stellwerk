import { useState } from 'react';
import type { AgentAccess, AgentLink } from './link';
import { readCode } from './wire/code';

const CODE = readCode('K7M2-9QXD')!;

/** The states that `?agent=` asks for, to look at them while nothing is wired. */
const STATES: Readonly<Record<string, () => AgentLink>> = {
  waiting: () => ({ state: 'waiting', code: CODE }),
  quiet: () => ({ state: 'waiting', code: CODE, quiet: true }),
  asking: () => ({ state: 'asking', code: CODE }),
  connected: () => ({ state: 'connected', since: Date.now(), client: 'Claude Code' }),
  unnamed: () => ({ state: 'connected', since: Date.now() }),
  safari: () => ({ state: 'unreachable', reason: 'safari' }),
  browser: () => ({ state: 'unreachable', reason: 'browser' }),
  refused: () => ({ state: 'unreachable', reason: 'refused' }),
};

export function useMadeUpAgent(): AgentAccess {
  const [link, setLink] = useState<AgentLink>(
    () => STATES[new URLSearchParams(window.location.search).get('agent') ?? '']?.() ?? { state: 'off' },
  );
  const off = () => setLink({ state: 'off' });
  return { link, doings: { switchOn: () => setLink(STATES.waiting!()), switchOff: off, cutOff: off } };
}
