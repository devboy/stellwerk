/** The pairing exchange with one page, from its `hello` to a proof that is right or is another code's. */
import type { PairingCode } from '../src/agent/wire/code.ts';
import { makeNonce, proofOf, sameProof } from '../src/agent/wire/proof.ts';
import { fromPage, type BridgeMessage, type Farewell } from '../src/agent/wire/protocol.ts';
import type { Channel } from './channel.ts';
import type { Clock } from './clock.ts';

export const say = (channel: Channel, message: BridgeMessage) => channel.send(JSON.stringify(message));

export function dismiss(channel: Channel, why: Farewell) {
  say(channel, { t: 'bye', why });
  channel.close();
}

export function pairPage(
  clock: Clock,
  channel: Channel,
  code: PairingCode,
  client: string | undefined,
  timeoutMs: number,
  outcome: {
    /** The page proved the code and has been told the bridge's proof. */
    paired(): void;
    /** The page showed another code and has been turned away. */
    otherCode(): void;
  },
) {
  const bridgeNonce = makeNonce();
  let pageNonce: string | undefined;
  let over = false;
  const end = (why?: Farewell) => {
    over = true;
    stopTimer();
    if (why) dismiss(channel, why);
  };
  const stopTimer = clock.after(timeoutMs, () => end('protocol'));

  const prove = async (nonce: string, proof: string) => {
    const expected = await proofOf(code, 'page', nonce, bridgeNonce);
    const answer = await proofOf(code, 'bridge', nonce, bridgeNonce);
    if (over) return;
    if (!sameProof(proof, expected)) {
      outcome.otherCode();
      return end('other-code');
    }
    end();
    say(channel, { t: 'paired', proof: answer, client });
    outcome.paired();
  };

  let proving = false;
  channel.listen({
    frame(frame) {
      if (over) return;
      const message = fromPage(frame);
      if (message?.t === 'hello' && pageNonce === undefined) {
        pageNonce = message.pageNonce;
        say(channel, { t: 'challenge', bridgeNonce });
      } else if (message?.t === 'proof' && pageNonce !== undefined && !proving) {
        proving = true;
        void prove(pageNonce, message.proof);
      } else if (message?.t === 'bye') {
        end();
        channel.close();
      } else end('protocol');
    },
    closed: () => end(),
  });

  /** For when the pairing is over for reasons of its own. */
  return (why: Farewell) => {
    if (!over) end(why);
  };
}
