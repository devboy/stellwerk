/** What the link takes from the browser, and what this browser can do at all. */
import { makeCode } from '../wire/code.ts';
import { makeNonce } from '../wire/proof.ts';
import { agentUrl, portsOfBuild } from '../wire/protocol.ts';
import type { Dial, Permission, Ports } from './machine.ts';

type Here = {
  protocol: string;
  hostname: string;
  vendor: string;
  /** Has WebSockets and can work out a proof, which takes a secure context. */
  capable: boolean;
};

const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]'];
/** Under this name or the one before it, as far as the browser knows either. */
const PERMISSIONS = ['loopback-network', 'local-network-access'];

/**
 * Why this browser cannot connect, or null. WebKit, which every browser of Apple's vendor string runs on, takes a
 * loopback WebSocket from an https page for mixed content.
 */
export const unreachableFrom = ({ protocol, vendor, capable }: Omit<Here, 'hostname'>): Ports['unreachable'] =>
  !capable ? 'browser' : protocol === 'https:' && vendor.startsWith('Apple') ? 'safari' : null;

export async function loopbackPermission(
  hostname: string,
  ask: (name: string) => Promise<{ state: Permission }>,
): Promise<Permission> {
  // A page of this device reaches this device without being asked about it.
  if (LOOPBACK.includes(hostname)) return 'granted';
  for (const name of PERMISSIONS) {
    try {
      return (await ask(name)).state;
    } catch {
      // Not a name this browser knows.
    }
  }
  return 'unknown';
}

const dial: Dial = (port, { opened, frame, closed }) => {
  const socket = new WebSocket(agentUrl(port));
  socket.onopen = opened;
  // Anything but text is no frame of the bridge, and reads as a broken one.
  socket.onmessage = ({ data }) => frame(typeof data === 'string' ? data : '');
  socket.onclose = closed;
  return socket;
};

export function browserPorts(): Omit<Ports, 'edits'> {
  const { protocol, hostname } = window.location;
  return {
    dial,
    agentPorts: portsOfBuild(import.meta.env.VITE_TEST_HOOKS, import.meta.env.VITE_AGENT_PORTS),
    clock: {
      now: Date.now,
      after(ms, run) {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
    },
    random: { code: makeCode, nonce: makeNonce },
    permission: () =>
      loopbackPermission(hostname, name => navigator.permissions.query({ name: name as PermissionName })),
    unreachable: unreachableFrom({
      protocol,
      vendor: navigator.vendor,
      capable: 'WebSocket' in window && !!globalThis.crypto?.subtle,
    }),
  };
}
