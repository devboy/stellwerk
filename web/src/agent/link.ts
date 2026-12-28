import type { PairingCode } from './wire/code.ts';

/** How the page stands with a coding agent. The views render this and know nothing else about the connection. */
export type AgentLink =
  /**
   * `unanswered`: nothing connected in time; `left`: the bridge ended the link; `failed`: too many pairings came to
   * nothing; `flooded`: too many calls were waiting.
   */
  | { state: 'off'; note?: 'unanswered' | 'left' | 'failed' | 'flooded' }
  /** `quiet`: for a while now no bridge has answered. */
  | { state: 'waiting'; code: PairingCode; quiet?: true }
  /** The browser is showing its own question whether this page may reach apps on this device. */
  | { state: 'asking'; code: PairingCode }
  | { state: 'connected'; since: number; client?: string }
  /** `safari` and `browser`: this one cannot connect at all, and only Safari is named; `refused`: it was not allowed to. */
  | { state: 'unreachable'; reason: 'safari' | 'browser' | 'refused' };

export type AgentDoings = {
  switchOn(): void;
  switchOff(): void;
  cutOff(): void;
};

export type AgentAccess = { link: AgentLink; doings: AgentDoings };
