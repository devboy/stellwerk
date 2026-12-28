/**
 * The page's connection to an agent bridge, from the moment the switch is on: it tries the ports in turn, proves the
 * pairing code, checks the bridge's proof, and then carries the bridge's calls out one at a time. Socket, clock,
 * randomness and the edits are handed in.
 */
import { checked, type Edit } from '../../model/edits/list.ts';
import type { AgentDoings, AgentLink } from '../link.ts';
import type { PairingCode } from '../wire/code.ts';
import { proofOf, sameProof } from '../wire/proof.ts';
import {
  fromBridge,
  MAX_FRAME_BYTES,
  PAIRED_REPLY_MS,
  PAIRING_WAIT_MS,
  PROTOCOL_VERSION,
  type BridgeMessage,
  type Farewell,
  type Outcome,
  type PageMessage,
} from '../wire/protocol.ts';

/** The rest between one round of the ports and the next. */
export const RETRY_MS = 1_000;
/** A bridge that wanted another page is left alone this long, so that the right one gets in. */
export const TURNED_AWAY_MS = 5_000;
/** Without an answer for this long, no bridge is taken to be running. */
export const QUIET_AFTER_MS = 20_000;
/** An attempt still pending after this long is waiting for something, most likely the browser's own question. */
export const ASKING_AFTER_MS = 1_000;
/** After this many broken pairings in one switching-on, what answers on the ports is not taken for a bridge. */
export const MAX_FAILED_PAIRINGS = 3;
/** The bridge sends one call at a time; far more than that waiting is not it. */
export const MAX_WAITING_CALLS = 32;

export type Socket = { send(frame: string): void; close(): void };
export type SocketEvents = { opened(): void; frame(frame: string): void; closed(): void };
export type Dial = (port: number, events: SocketEvents) => Socket;

export type Clock = {
  now(): number;
  /** Returns what calls it off. */
  after(ms: number, run: () => void): () => void;
};

/** What the browser says about this page reaching apps on this device; `unknown` where it does not say. */
export type Permission = 'granted' | 'denied' | 'prompt' | 'unknown';

export type Ports = {
  dial: Dial;
  /** Where bridges may listen, tried in this order. */
  agentPorts: readonly number[];
  clock: Clock;
  random: { code(): PairingCode; nonce(): string };
  permission(): Promise<Permission>;
  /** Why this browser cannot connect at all, or null. */
  unreachable: 'safari' | 'browser' | null;
  edits: { carryOut(edit: Edit): Promise<Outcome> };
};

export type Link = AgentDoings & {
  state(): AgentLink;
  subscribe(listener: () => void): () => void;
};

/** One socket, from dialling to its end. */
type Attempt = {
  port: number;
  socket: Socket;
  stage: 'dialling' | 'greeting' | 'signing' | 'proving' | 'verifying' | 'paired' | 'failed';
  opened: boolean;
  pageNonce: string;
  stopTimer?: () => void;
  /** The proof the bridge has to show, worked out before the page's own goes out. */
  expected?: string;
  /** What was asked of the edits so far, so that each call waits for the one before. */
  work: Promise<void>;
  /** Calls taken and not yet answered. */
  calls: number;
};

/** From the switch going on until it goes off. */
type Run = {
  code: PairingCode;
  attempt?: Attempt;
  /** Where in this round of the ports it stands; -1 between rounds. */
  at: number;
  /** The ports that turned this page away, and until when they are not tried again. */
  leftAlone: Map<number, number>;
  stopRetry?: () => void;
  stopWaiting(): void;
  quiet: boolean;
  failed: number;
  stopListening?: () => void;
};

const tooLarge: Outcome = { done: false, refused: 'The answer is too large to send' };
const bytes = new TextEncoder();
/** A character takes three bytes at most, so only a long frame has to be measured. */
const fits = (frame: string) => frame.length * 3 <= MAX_FRAME_BYTES || bytes.encode(frame).length <= MAX_FRAME_BYTES;

export function createLink({ dial, agentPorts, clock, random, permission, unreachable, edits }: Ports): Link {
  let state: AgentLink = unreachable ? { state: 'unreachable', reason: unreachable } : { state: 'off' };
  let run: Run | undefined;
  const listeners = new Set<() => void>();

  function publish(next: AgentLink) {
    state = next;
    listeners.forEach(listener => listener());
  }

  const waiting = (of: Run) => publish({ state: 'waiting', code: of.code, ...(of.quiet && { quiet: true }) });

  /** Something answered, or the run begins: from here on silence counts anew. */
  function listenForSilence(of: Run) {
    of.stopListening?.();
    of.quiet = false;
    of.stopListening = clock.after(QUIET_AFTER_MS, () => {
      of.quiet = true;
      if (state.state === 'waiting') waiting(of);
    });
  }

  const isCurrent = (of: Run, attempt: Attempt) => run === of && of.attempt === attempt;
  const say = (attempt: Attempt, message: PageMessage) => attempt.socket.send(JSON.stringify(message));

  function drop(of: Run, farewell?: Farewell) {
    const { attempt } = of;
    if (!attempt) return;
    of.attempt = undefined;
    attempt.stopTimer?.();
    if (farewell && attempt.opened) say(attempt, { t: 'bye', why: farewell });
    attempt.socket.close();
  }

  /** Ends the run: the switch is off, or the browser will not let it through. */
  function finish(next: AgentLink, farewell: Farewell = 'disconnected') {
    if (run) {
      run.stopWaiting();
      run.stopRetry?.();
      run.stopListening?.();
      drop(run, farewell);
      run = undefined;
    }
    publish(next);
  }

  const rest = (of: Run) => (of.stopRetry = clock.after(RETRY_MS, () => advance(of)));

  /** On to the next port of this round that is not being left alone; after the last one comes a rest. */
  function advance(of: Run) {
    while (++of.at < agentPorts.length) {
      const port = agentPorts[of.at]!;
      if ((of.leftAlone.get(port) ?? 0) <= clock.now()) return connect(of, port);
    }
    of.at = -1;
    rest(of);
  }

  /** The bridge there is not the one for this page: no failure, and the code stays. */
  function turnedAway(of: Run, { port }: Attempt) {
    of.leftAlone.set(port, clock.now() + TURNED_AWAY_MS);
    drop(of);
    waiting(of);
    advance(of);
  }

  /** A pairing that broke spends its code. */
  function spend(of: Run, farewell?: Farewell) {
    if (++of.failed >= MAX_FAILED_PAIRINGS) return finish({ state: 'off', note: 'failed' }, farewell);
    drop(of, farewell);
    of.code = random.code();
    waiting(of);
    rest(of);
  }

  /** The attempt never got through: nobody listens yet, or the browser is against it. */
  async function missed(of: Run, attempt: Attempt) {
    attempt.stage = 'failed';
    attempt.stopTimer?.();
    const allowed = await permission();
    if (!isCurrent(of, attempt)) return;
    if (allowed === 'denied') return finish({ state: 'unreachable', reason: 'refused' });
    of.attempt = undefined;
    waiting(of);
    advance(of);
  }

  function connect(of: Run, port: number) {
    const attempt: Attempt = {
      port,
      stage: 'dialling',
      opened: false,
      pageNonce: random.nonce(),
      work: Promise.resolve(),
      calls: 0,
      socket: dial(port, {
        opened: () => isCurrent(of, attempt) && greet(of, attempt),
        frame: frame => isCurrent(of, attempt) && receive(of, attempt, frame),
        closed() {
          if (!isCurrent(of, attempt)) return;
          if (!attempt.opened) void missed(of, attempt);
          else if (attempt.stage === 'paired') finish({ state: 'off', note: 'left' });
          else spend(of);
        },
      }),
    };
    of.attempt = attempt;
    attempt.stopTimer = clock.after(ASKING_AFTER_MS, async () => {
      const allowed = await permission();
      if (allowed !== 'granted' && isCurrent(of, attempt) && attempt.stage === 'dialling')
        publish({ state: 'asking', code: of.code });
    });
  }

  /** The other side has this long for its next step of the handshake. */
  function expect(of: Run, attempt: Attempt) {
    attempt.stopTimer?.();
    attempt.stopTimer = clock.after(PAIRED_REPLY_MS, () => spend(of, 'protocol'));
  }

  function greet(of: Run, attempt: Attempt) {
    attempt.opened = true;
    attempt.stage = 'greeting';
    listenForSilence(of);
    waiting(of);
    expect(of, attempt);
    say(attempt, { t: 'hello', v: PROTOCOL_VERSION, pageNonce: attempt.pageNonce });
  }

  async function prove(of: Run, attempt: Attempt, bridgeNonce: string) {
    const proof = await proofOf(of.code, 'page', attempt.pageNonce, bridgeNonce);
    const expected = await proofOf(of.code, 'bridge', attempt.pageNonce, bridgeNonce);
    if (!isCurrent(of, attempt)) return;
    attempt.expected = expected;
    attempt.stage = 'proving';
    expect(of, attempt);
    say(attempt, { t: 'proof', proof });
  }

  function receive(of: Run, attempt: Attempt, frame: string) {
    const message = fromBridge(frame);
    if (message?.t === 'bye') {
      if (attempt.stage === 'verifying' || attempt.stage === 'paired') finish({ state: 'off', note: 'left' });
      else if (message.why === 'protocol') spend(of);
      else turnedAway(of, attempt);
    } else if (message?.t === 'challenge' && attempt.stage === 'greeting') {
      attempt.stage = 'signing';
      attempt.work = prove(of, attempt, message.bridgeNonce);
    } else if (message?.t === 'paired' && attempt.stage === 'proving') {
      attempt.stage = 'verifying';
      attempt.stopTimer?.();
      attempt.work = attempt.work.then(() => accept(of, attempt, message));
    } else if (message?.t === 'call' && (attempt.stage === 'verifying' || attempt.stage === 'paired')) {
      if (++attempt.calls > MAX_WAITING_CALLS) return finish({ state: 'off', note: 'flooded' }, 'protocol');
      attempt.work = attempt.work.then(() => carry(of, attempt, message));
    } else if (attempt.stage === 'paired') finish({ state: 'off', note: 'left' }, 'protocol');
    else spend(of, 'protocol');
  }

  function accept(of: Run, attempt: Attempt, { proof, client }: Extract<BridgeMessage, { t: 'paired' }>) {
    if (!isCurrent(of, attempt)) return;
    if (!attempt.expected || !sameProof(proof, attempt.expected)) return spend(of, 'protocol');
    attempt.stage = 'paired';
    of.stopWaiting();
    of.stopListening?.();
    publish({ state: 'connected', since: clock.now(), ...(client !== undefined && { client }) });
  }

  async function carry(of: Run, attempt: Attempt, { id, name, params }: Extract<BridgeMessage, { t: 'call' }>) {
    if (!isCurrent(of, attempt)) return;
    const edit = checked(name, params);
    const outcome: Outcome = 'refused' in edit ? { done: false, ...edit } : await edits.carryOut(edit);
    if (!isCurrent(of, attempt)) return;
    attempt.calls--;
    const frame = JSON.stringify({ t: 'answer', id, outcome } satisfies PageMessage);
    if (fits(frame)) attempt.socket.send(frame);
    else say(attempt, { t: 'answer', id, outcome: tooLarge });
  }

  const switchOff = () => {
    if (run) finish({ state: 'off' });
  };

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    switchOn() {
      if (run || unreachable) return;
      const started: Run = {
        code: random.code(),
        at: -1,
        leftAlone: new Map(),
        stopWaiting: clock.after(PAIRING_WAIT_MS, () => finish({ state: 'off', note: 'unanswered' }, 'expired')),
        quiet: false,
        failed: 0,
      };
      run = started;
      listenForSilence(started);
      waiting(started);
      advance(started);
    },
    switchOff,
    cutOff: switchOff,
  };
}
