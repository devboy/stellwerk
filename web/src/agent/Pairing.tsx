import { useState } from 'react';
import { Choice } from '../design';
import { CopyLine } from './CopyLine';
import { shownCode, type PairingCode } from './wire/code';
import { bridgeCommand, clientsFor, NOTHING_ASKED, sentenceFor, type Client } from './words';

declare const __APP_VERSION__: string;

const CLIENTS = clientsFor(
  bridgeCommand(import.meta.env.VITE_AGENT_BRIDGE_FILE, window.location.origin, __APP_VERSION__),
);

/** What the person does on the agent's side: install once, then say the code. */
export function Pairing({ code, quiet }: { code: PairingCode; quiet?: boolean | undefined }) {
  const [client, setClient] = useState<Client>('claude'),
    { install, where } = CLIENTS.find(({ value }) => value === client)!;
  return (
    <>
      <section className="agent-code" aria-labelledby="agent-code-title">
        <h3 id="agent-code-title" className="k-small">
          Your pairing code
        </h3>
        <p className="agent-code__value">{shownCode(code)}</p>
        <p className="k-small">This code tells your agent which page to work in.</p>
      </section>
      <section className="agent-step" aria-labelledby="agent-install-title">
        <h3 id="agent-install-title" className="k-heading">
          Install it once
        </h3>
        <Choice<Client> label="Your agent" value={client} options={CLIENTS} onChange={setClient} />
        <p className="k-small">{where}</p>
        <CopyLine key={install} text={install} what="the install command" command />
      </section>
      {quiet && <p role="status">{NOTHING_ASKED}</p>}
      <section className="agent-step" aria-labelledby="agent-say-title">
        <h3 id="agent-say-title" className="k-heading">
          Then tell your agent
        </h3>
        <CopyLine key={code} text={sentenceFor(code)} whole={shownCode(code)} what="the sentence" main />
      </section>
    </>
  );
}
