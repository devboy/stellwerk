/** Each side shows that it knows the pairing code without sending it. */
import type { PairingCode } from './code.ts';

const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

export const makeNonce = () => hex(crypto.getRandomValues(new Uint8Array(16)));

/** HMAC-SHA256 keyed with the code; the role keeps one side's proof from passing as the other's. */
export async function proofOf(code: PairingCode, role: 'page' | 'bridge', pageNonce: string, bridgeNonce: string) {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', bytes.encode(code), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const signed = await crypto.subtle.sign('HMAC', key, bytes.encode(`${role}|${pageNonce}|${bridgeNonce}`));
  return hex(new Uint8Array(signed));
}

/** Compares in a time that does not tell how much of the proof was right. */
export function sameProof(given: string, expected: string) {
  let difference = given.length ^ expected.length;
  for (let at = 0; at < expected.length; at++) difference |= given.charCodeAt(at) ^ expected.charCodeAt(at);
  return difference === 0;
}
