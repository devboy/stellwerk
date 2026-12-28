import { Button, Sheet, Toggle } from '../design';
import type { AgentAccess, AgentLink } from './link';
import { isFramed } from './frame';
import { Pairing } from './Pairing';
import { agentName, CONNECTED_WHAT, CONNECTED_WHERE, OFF_NOTES, WAITING_DETAIL } from './words';
import './agent.css';

const RACKS_STAY = 'Your racks stay in this browser and can be saved to a file to take along.';

const UNREACHABLE = {
  safari: { title: 'Safari cannot connect to an agent yet: use Chrome or Firefox.', text: RACKS_STAY },
  browser: { title: 'This browser cannot connect to an agent yet: use Chrome or Firefox.', text: RACKS_STAY },
  refused: {
    title: 'The connection was not allowed',
    text: 'The browser did not let this page reach apps on this device. Allow that in the site settings, beside the address, then switch on again.',
  },
} as const;

const DETAIL = { off: 'Off', waiting: WAITING_DETAIL, asking: 'Waiting for your browser' } as const;

/** Lets a coding agent in, says how far that has come, and shows it the door. */
export function AgentSheet({ link, doings, onClose }: AgentAccess & { onClose(): void }) {
  return (
    <Sheet title="Connect an agent" onClose={onClose}>
      <div className="agent-sheet" data-testid="agent-sheet">
        <State link={link} doings={doings} />
      </div>
    </Sheet>
  );
}

function State({ link, doings }: AgentAccess) {
  if (link.state === 'connected') return <Connected since={link.since} client={link.client} onCutOff={doings.cutOff} />;
  if (isFramed(window))
    return <p>An agent can only connect when Stellwerk is open in its own tab, not inside another page.</p>;
  if (link.state === 'unreachable')
    return (
      <>
        <section className="agent-step" role="alert">
          <h3 className="k-heading">{UNREACHABLE[link.reason].title}</h3>
          <p>{UNREACHABLE[link.reason].text}</p>
        </section>
        {link.reason === 'refused' && <Switch detail={DETAIL.off} on={false} doings={doings} />}
      </>
    );
  return (
    <>
      <Switch detail={DETAIL[link.state]} on={link.state !== 'off'} doings={doings} />
      {link.state === 'off' ? (
        <>
          {link.note && <p role="status">{OFF_NOTES[link.note]}</p>}
          <p>A coding agent such as Claude Code or Codex can then plan and patch with you, here in this open page.</p>
          <p>Nothing connects until this is on.</p>
        </>
      ) : (
        <>
          {link.state === 'asking' && (
            <p className="agent-asking" role="status">
              Your browser is asking, at the top of this window, whether this page may reach apps on this device. Choose{' '}
              <strong>Allow</strong>.
            </p>
          )}
          <Pairing code={link.code} quiet={link.state === 'waiting' && link.quiet} />
        </>
      )}
    </>
  );
}

function Switch({ detail, on, doings }: { detail: string; on: boolean; doings: AgentAccess['doings'] }) {
  return (
    <Toggle
      label="Let an agent connect"
      detail={detail}
      on={on}
      onChange={wanted => (wanted ? doings.switchOn() : doings.switchOff())}
    />
  );
}

function Connected({
  since,
  client,
  onCutOff,
}: Omit<Extract<AgentLink, { state: 'connected' }>, 'state'> & { onCutOff(): void }) {
  return (
    <section className="agent-step" aria-labelledby="agent-connected-title">
      <h3 id="agent-connected-title" className="k-heading agent-connected">
        <i aria-hidden="true" />
        {agentName(client) ?? 'An agent'} is connected
      </h3>
      <p className="k-small">Since {new Date(since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
      <p>{CONNECTED_WHERE}</p>
      <p>{CONNECTED_WHAT}</p>
      <Button look="remove" onClick={onCutOff}>
        Cut off
      </Button>
    </section>
  );
}
