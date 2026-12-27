import './agent.css';
import { agentName } from './words';

/** Stays in the top bar for as long as an agent is connected, and leads to where it can be cut off. */
export function AgentSign({ client, onOpen }: { client?: string; onOpen(): void }) {
  const words = `${agentName(client) ?? 'Agent'} connected`;
  return (
    <button type="button" className="agent-sign" aria-label={words} title={words} onClick={onOpen}>
      <i aria-hidden="true" />
      <span>{words}</span>
    </button>
  );
}
