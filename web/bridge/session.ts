/**
 * Where the bridge stands: idle (nothing listens), listening (a code is given, the port is open), paired (one page,
 * calls go through), closed (the bridge is ending). A pairing that runs out or is cut leads back to idle.
 */
import { readCode, type PairingCode } from '../src/agent/wire/code.ts';
import { fromPage, PAIRING_WAIT_MS, type Farewell, type Outcome } from '../src/agent/wire/protocol.ts';
import type { Cancel, Clock } from './clock.ts';
import type { Channel, Listener, OpenListener } from './channel.ts';
import { dismiss, pairPage, say } from './handshake.ts';
import { createRelay, type Answer, type Relay } from './relay.ts';
import * as words from './words.ts';

export type Times = {
  /** How long the port waits for the page that shows the code. */
  pairingMs: number;
  /** How long one `connect` call waits before it hands the wait back to the agent, whose tool calls have limits. */
  waitMs: number;
  /** How long one `connect` call waits before it takes pages that all showed another code to mean there is no other. */
  unmatchedMs: number;
  /** How long a connected page gets from `hello` to its proof. */
  handshakeMs: number;
  callMs: number;
};

export const TIMES: Times = {
  pairingMs: PAIRING_WAIT_MS,
  waitMs: 45_000,
  unmatchedMs: 30_000,
  handshakeMs: 3_000,
  callMs: 30_000,
};

export type Said = { failed: boolean; text: string };
const told = (text: string): Said => ({ failed: false, text });
const failed = (text: string): Said => ({ failed: true, text });

type Pairing = {
  code: PairingCode;
  client: string | undefined;
  settled: Promise<Said>;
  settle(said: Said): void;
  stopTimer: Cancel;
  /** The pages that have come to the port, and those of them that showed another code. */
  pages: { answered: number; turnedAway: number };
  listener?: Listener;
  /** Ends the exchange with the page that is connected but not yet paired. */
  drop?: (why: Farewell) => void;
};

type State =
  | { at: 'idle' }
  | { at: 'listening'; pairing: Pairing }
  | { at: 'paired'; listener: Listener; channel: Channel; relay: Relay }
  | { at: 'closed' };

export type Session = {
  readonly state: State['at'];
  /** Opens the port for a page that proves this code, and says what came of it. */
  connect(written: string, client?: string, signal?: AbortSignal): Promise<Said>;
  disconnect(): Said;
  call(name: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<Answer>;
  /** For good: the bridge is ending. */
  close(): void;
};

export function createSession(clock: Clock, open: OpenListener, times: Times = TIMES): Session {
  let state: State = { at: 'idle' };

  /** Closes whatever is open and tells the page why. */
  function end(why: Farewell, said: Said) {
    const was = state;
    state = { at: 'idle' };
    if (was.at === 'listening') {
      was.pairing.stopTimer();
      was.pairing.drop?.(why);
      was.pairing.listener?.close();
      was.pairing.settle(said);
    } else if (was.at === 'paired') {
      was.relay.cut();
      dismiss(was.channel, why);
      was.listener.close();
    }
  }

  const current = (pairing: Pairing) => state.at === 'listening' && state.pairing === pairing;

  function paired(pairing: Pairing, channel: Channel) {
    pairing.stopTimer();
    const relay = createRelay(clock, (id, name, params) => say(channel, { t: 'call', id, name, params }), times.callMs);
    state = { at: 'paired', listener: pairing.listener!, channel, relay };
    channel.allowLargeFrames();
    const mine = () => state.at === 'paired' && state.channel === channel;
    channel.listen({
      frame(frame) {
        const message = fromPage(frame);
        if (message?.t === 'answer') relay.answer(message.id, message.outcome);
        else if (mine()) end(message?.t === 'bye' ? 'disconnected' : 'protocol', told(words.DISCONNECTED));
      },
      closed: () => void (mine() && end('disconnected', told(words.DISCONNECTED))),
    });
    pairing.settle(told(words.CONNECTED));
  }

  function start(code: PairingCode, client: string | undefined) {
    const { promise: settled, resolve: settle } = Promise.withResolvers<Said>();
    const stopTimer = clock.after(times.pairingMs, () => end('expired', failed(words.NO_SUCH_PAGE)));
    const pages = { answered: 0, turnedAway: 0 };
    const pairing: Pairing = { code, client, settled, settle, stopTimer, pages };
    state = { at: 'listening', pairing };

    open(channel => {
      if (!current(pairing)) return dismiss(channel, 'disconnected');
      pages.answered++;
      pairing.drop = pairPage(clock, channel, code, client, times.handshakeMs, {
        paired: () => (current(pairing) ? paired(pairing, channel) : dismiss(channel, 'disconnected')),
        otherCode: () => pages.turnedAway++,
      });
    }).then(
      listener => {
        if (current(pairing)) pairing.listener = listener;
        else listener.close();
      },
      (error: NodeJS.ErrnoException) => {
        if (!current(pairing)) return;
        end(
          'disconnected',
          failed(error.code === 'EADDRINUSE' ? words.PORTS_TAKEN : words.notListening(error.message)),
        );
      },
    );
    return pairing;
  }

  /** What became of the pairing, or that it still waits. */
  function awaited(pairing: Pairing, signal?: AbortSignal) {
    const { promise, resolve } = Promise.withResolvers<Said>();
    const stop = () => {
      stopTimer();
      stopVerdict();
      signal?.removeEventListener('abort', stop);
      resolve(told(words.STILL_WAITING));
    };
    const stopTimer = clock.after(times.waitMs, stop);
    const stopVerdict = clock.after(times.unmatchedMs, () => {
      const { answered, turnedAway } = pairing.pages;
      // Without a page at all, the one meant may yet be switched on.
      if (current(pairing) && answered && answered === turnedAway) end('other-code', failed(words.NO_SUCH_PAGE));
    });
    signal?.addEventListener('abort', stop);
    void pairing.settled.then(said => {
      // `stop` answers with the wait going on, so the outcome has to be in first.
      resolve(said);
      stop();
    });
    return promise;
  }

  return {
    get state() {
      return state.at;
    },

    connect(written, client, signal) {
      const code = readCode(written);
      if (!code) return Promise.resolve(failed(words.NOT_A_CODE));
      if (state.at === 'closed') return Promise.resolve(failed(words.GIVEN_UP));
      if (state.at === 'paired') return Promise.resolve(failed(words.ALREADY_CONNECTED));
      if (state.at === 'listening' && state.pairing.code === code) return awaited(state.pairing, signal);
      end('disconnected', failed(words.GIVEN_UP));
      return awaited(start(code, client), signal);
    },

    disconnect() {
      end('disconnected', failed(words.GIVEN_UP));
      return told(words.DISCONNECTED);
    },

    call(name, params, signal) {
      if (state.at !== 'paired') return Promise.resolve({ from: 'bridge', refused: words.NOT_CONNECTED });
      return state.relay.call(name, params, signal);
    },

    close() {
      end('disconnected', failed(words.GIVEN_UP));
      state = { at: 'closed' };
    },
  };
}
