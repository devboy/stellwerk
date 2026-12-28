/** For test runs, never released: the bridge with ports and a pairing window that the environment names. */
import { portsNamed } from '../src/agent/wire/protocol.ts';
import { TIMES } from './session.ts';
import { startBridge } from './start.ts';

const { STELLWERK_AGENT_PORTS, STELLWERK_AGENT_PAIRING_MS } = process.env;

startBridge({
  ports: portsNamed(STELLWERK_AGENT_PORTS),
  times: STELLWERK_AGENT_PAIRING_MS ? { ...TIMES, pairingMs: Number(STELLWERK_AGENT_PAIRING_MS) } : TIMES,
});
