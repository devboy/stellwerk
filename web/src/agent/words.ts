import { UNDO_STEPS } from '../model/limits.ts';
import { shownCode, type PairingCode } from './wire/code.ts';
import { PAIRING_WAIT_MS, PUBLIC_PAGE } from './wire/protocol.ts';

/** The bridge as the release of this tag carries it. */
export const releaseUrl = (tag: string, repository = 'devboy/stellwerk') =>
  `https://github.com/${repository}/releases/download/${tag}/stellwerk-mcp.tgz`;
const TERMINAL = 'Run this in a terminal.';

/**
 * What starts the bridge for the page at this origin: the package released with this version of the app, or the file a
 * build of one's own has packed. The released one takes the public page unasked; any other page has to be named to it.
 */
export const bridgeCommand = (file: string | undefined, origin: string, version: string) => {
  const bridge = file ? `file:${file}` : releaseUrl(`v${version}`);
  const page = file || origin !== PUBLIC_PAGE ? ` --page ${origin}` : '';
  return `npx -y ${bridge}${page}`;
};

export type Client = 'claude' | 'codex' | 'omp' | 'pi';

/** The agents there are instructions for, each with what installs this command in it. */
export const clientsFor = (
  run: string,
): readonly { value: Client; label: string; where: string; install: string }[] => [
  {
    value: 'claude',
    label: 'Claude Code',
    where: TERMINAL,
    install: `claude mcp add --scope user stellwerk -- ${run}`,
  },
  { value: 'codex', label: 'Codex', where: TERMINAL, install: `codex mcp add stellwerk -- ${run}` },
  { value: 'omp', label: 'omp', where: 'Type this inside omp.', install: `/mcp add stellwerk --scope user -- ${run}` },
  { value: 'pi', label: 'pi', where: TERMINAL, install: `pi mcp add stellwerk -- ${run}` },
];

export const sentenceFor = (code: PairingCode) => `Use the stellwerk MCP tools: connect with code ${shownCode(code)}`;

export const WAITING_DETAIL = `Waiting for your agent, up to ${PAIRING_WAIT_MS / 60_000} minutes`;

/** The bridge listens only once the agent calls `connect`, so silence does not mean that none is installed. */
export const NOTHING_ASKED =
  'No agent has asked to connect yet. If the bridge is not installed, use the line above and start a new agent session; then give your agent the sentence below.';

export const CONNECTED_WHAT = `It can do what you could do here yourself. Its steps go into undo like your own; undo keeps the last ${UNDO_STEPS}.`;
export const CONNECTED_WHERE = 'It works on whichever rack or desk is open here.';

/** Why the switch went off by itself. */
export const OFF_NOTES = {
  unanswered: 'No agent connected in time, so the switch is off again.',
  left: 'The agent disconnected.',
  failed: 'Pairing failed three times, so the switch is off again.',
  flooded: 'The agent sent more calls at once than the page takes, so it was cut off.',
} as const;

/** How agents call themselves when they connect. */
const HANDSHAKES: readonly (readonly [RegExp, string])[] = [
  [/^claude-code$/i, 'Claude Code'],
  [/^codex\b/i, 'Codex'],
  [/^omp-coding-agent$/i, 'omp'],
  [/^pi\b/i, 'pi'],
];
const LONGEST_NAME = 32;

/** What to call the agent that sent this name, or null for none. The name is from outside and not to be trusted. */
export function agentName(sent: string | undefined): string | null {
  // Control and direction characters could make the words around the name read as something else.
  const name = sent?.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim();
  if (!name) return null;
  const known = HANDSHAKES.find(([pattern]) => pattern.test(name));
  if (known) return known[1];
  const letters = [...name];
  return letters.length > LONGEST_NAME ? `${letters.slice(0, LONGEST_NAME - 1).join('')}…` : name;
}
