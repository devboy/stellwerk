/**
 * What the page and the agent bridge say to each other: text frames of JSON on one loopback WebSocket. The page opens
 * with `hello`, proves the pairing code first, and then answers the bridge's calls one at a time.
 */

export const PROTOCOL_VERSION = 1;

/**
 * One for each agent at work at the same time: a bridge takes the first that is free, a page tries them in turn. In the
 * dynamic range, which IANA assigns to nobody, and above the ports Linux hands out to outgoing connections
 * (32768-60999).
 */
export const AGENT_PORTS: readonly number[] = [61873, 61874, 61875, 61876];
/** The ports a test run names instead, comma-separated, to leave a live agent's alone; without a name, the fixed ones. */
export const portsNamed = (written: string | undefined) => (written ? written.split(',').map(Number) : AGENT_PORTS);
/** Only a page built for tests takes other ports: they widen what its content rule allows. */
export const portsOfBuild = (testHooks: string | undefined, written: string | undefined) =>
  testHooks ? portsNamed(written) : AGENT_PORTS;
export const AGENT_PATH = '/agent';
/** The origin of the public page, the only one a bridge takes unless it is started with another. */
export const PUBLIC_PAGE = 'https://devboy.github.io';
/** Where a bridge on this port listens, as the page's content rule names it in `connect-src`. */
export const agentOrigin = (port: number) => `ws://127.0.0.1:${port}`;
export const agentUrl = (port: number) => `${agentOrigin(port)}${AGENT_PATH}`;

/** Before pairing only the handshake comes, and a stranger may be sending it. */
export const MAX_UNPAIRED_FRAME_BYTES = 1024;
/** Once paired: room for the whole desk in one answer. */
export const MAX_FRAME_BYTES = 4 * 1024 * 1024;
/** What the page takes from the bridge, whose calls are small; in characters. */
export const MAX_BRIDGE_FRAME_LENGTH = 64 * 1024;

/** How long the page waits for each next step of the bridge in the handshake before it takes the pairing for broken. */
export const PAIRED_REPLY_MS = 3_000;
/** How long the agent switch stays on without a pairing, and the bridge keeps its port open for one. */
export const PAIRING_WAIT_MS = 600_000;

/**
 * Why a side ends the link. `other-code`: the bridge waits for a page that shows another code. `expired`: nobody paired
 * in time. `protocol`: a frame or a proof that should not have come, or one that did not come.
 */
const FAREWELLS = ['disconnected', 'other-code', 'expired', 'protocol'] as const;
export type Farewell = (typeof FAREWELLS)[number];

/** What came of a call, as the app words it. */
export type Outcome =
  { done: true; said: string; value?: unknown } | { done: false; refused: string; why?: string | undefined };

type Bye = { t: 'bye'; why: Farewell };

export type PageMessage =
  | { t: 'hello'; v: typeof PROTOCOL_VERSION; pageNonce: string }
  | { t: 'proof'; proof: string }
  | { t: 'answer'; id: number; outcome: Outcome }
  | Bye;

export type BridgeMessage =
  | { t: 'challenge'; bridgeNonce: string }
  /** `client` is the agent's program as it names itself, for the page to show. */
  | { t: 'paired'; proof: string; client?: string | undefined }
  | { t: 'call'; id: number; name: string; params: Record<string, unknown> }
  | Bye;

export const MAX_CLIENT_NAME = 100;

type Check = (value: unknown) => boolean;
type Checks = Record<string, Check>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text: Check = value => typeof value === 'string';
const matching =
  (pattern: RegExp): Check =>
  value =>
    typeof value === 'string' && pattern.test(value);
const optional =
  (check: Check): Check =>
  value =>
    value === undefined || check(value);
const nonce = matching(/^[0-9a-f]{32}$/);
const proof = matching(/^[0-9a-f]{64}$/);
const id: Check = value => Number.isSafeInteger(value) && (value as number) > 0;

/** Every key is a known one, and every known one passes. */
const shaped = (value: Record<string, unknown>, checks: Checks) =>
  Object.keys(value).every(key => Object.hasOwn(checks, key)) &&
  Object.entries(checks).every(([key, check]) => check(value[key]));

const DONE: Checks = { done: value => value === true, said: text, value: () => true };
const REFUSED: Checks = { done: value => value === false, refused: text, why: optional(text) };
const outcome: Check = value => isRecord(value) && shaped(value, value.done === true ? DONE : REFUSED);

const bye: Checks = { why: value => (FAREWELLS as readonly unknown[]).includes(value) };

const FROM_PAGE: Record<PageMessage['t'], Checks> = {
  hello: { v: value => value === PROTOCOL_VERSION, pageNonce: nonce },
  proof: { proof },
  answer: { id, outcome },
  bye,
};

const FROM_BRIDGE: Record<BridgeMessage['t'], Checks> = {
  challenge: { bridgeNonce: nonce },
  paired: { proof, client: optional(value => typeof value === 'string' && value.length <= MAX_CLIENT_NAME) },
  call: { id, name: matching(/^[a-z_]{1,64}$/), params: isRecord },
  bye,
};

function parse(frame: string, messages: Record<string, Checks>, longest: number): unknown {
  if (frame.length > longest) return null;
  let given: unknown;
  try {
    given = JSON.parse(frame);
  } catch {
    return null;
  }
  if (!isRecord(given)) return null;
  const { t, ...rest } = given;
  return typeof t === 'string' && Object.hasOwn(messages, t) && shaped(rest, messages[t]!) ? given : null;
}

/** A frame from the other side, which is not to be trusted: the message, or null if it is none. */
export const fromPage = (frame: string) => parse(frame, FROM_PAGE, MAX_FRAME_BYTES) as PageMessage | null;
export const fromBridge = (frame: string) => parse(frame, FROM_BRIDGE, MAX_BRIDGE_FRAME_LENGTH) as BridgeMessage | null;
