/** What the bridge itself says to the agent. What the page refuses is passed on in the page's own words. */
import { AGENT_PORTS } from '../src/agent/wire/protocol.ts';

const CONNECT_FIRST =
  'Before anything else, call `connect` with the pairing code the user gives you; then `read_desk`.';

/** For an agent that meets these tools cold. */
export const INSTRUCTIONS = `Stellwerk is a eurorack planner open in the user's browser; these tools work in that page.\n${CONNECT_FIRST}`;
export const CONNECT_DESCRIPTION =
  `Pairs with the Stellwerk page the user has open, a eurorack planner. ${CONNECT_FIRST} ` +
  'The code is shown in Stellwerk under Menu > Connect an agent once they switch it on; never guess one.';

export const NOT_CONNECTED =
  'Not connected. In Stellwerk, open Menu > Connect an agent, switch it on, and give me the code shown there.';
export const CONNECTED = 'Connected to Stellwerk.';
export const ALREADY_CONNECTED = 'Already connected to Stellwerk. Use disconnect first to pair with another code.';
export const DISCONNECTED = 'Disconnected from Stellwerk.';
export const NOT_A_CODE =
  'That is not a pairing code. It is eight letters and digits, like XXXX-XXXX, shown in Stellwerk under Menu > Connect an agent.';
export const NO_SUCH_PAGE =
  'No open Stellwerk page shows this code. Check the code in Menu > Connect an agent; it may also already be connected to another agent.';
export const STILL_WAITING =
  'Still waiting for the Stellwerk page that shows this code. Its agent switch has to be on, the browser may be asking ' +
  'for permission to reach apps on this device, and a page that already has an agent does not answer. Call connect ' +
  'again with the same code to go on waiting.';
export const GIVEN_UP = 'This pairing was given up before the page connected.';
export const PORTS_TAKEN =
  `All ${AGENT_PORTS.length} ports for Stellwerk agent bridges (${AGENT_PORTS[0]} to ${AGENT_PORTS.at(-1)}) are taken, ` +
  "so no further agent can connect. Close another agent session, or remove a second stellwerk entry from your agent's " +
  'MCP servers.';
export const notListening = (reason: string) => `Could not listen for Stellwerk: ${reason}`;
export const CUT_BEFORE_SENDING = 'The connection to Stellwerk was cut, so nothing was done.';
export const CUT_WHILE_WAITING =
  'The connection to Stellwerk was cut before it answered. It may or may not have happened; read the desk before trying again.';
export const NO_ANSWER =
  'Stellwerk did not answer in time. It may or may not have happened; read the desk before trying again.';
export const CANCELLED = 'Cancelled before it was sent to Stellwerk.';
export const unknownTool = (name: string) => `There is no tool called ${name}`;
