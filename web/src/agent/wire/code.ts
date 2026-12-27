/** The pairing code: a page shows its own and the user hands it to an agent, so that the right open page is picked. */

/** No 0/O, 1/I/L or U, which read or sound alike. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 8;
const WRITTEN = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`);

declare const pairing: unique symbol;
/** The bare symbols, upper case and ungrouped: what both sides use as their key. */
export type PairingCode = string & { readonly [pairing]: true };

export function makeCode(): PairingCode {
  // Bytes above the last whole multiple of the alphabet's size would favour its first symbols.
  const fair = 256 - (256 % ALPHABET.length);
  let code = '';
  while (code.length < LENGTH)
    for (const byte of crypto.getRandomValues(new Uint8Array(LENGTH)))
      if (byte < fair && code.length < LENGTH) code += ALPHABET[byte % ALPHABET.length];
  return code as PairingCode;
}

/** A code as a person or an agent writes it, in any case, with spaces or dashes; null if it cannot be one. */
export function readCode(written: string): PairingCode | null {
  const bare = written.replace(/[\s\p{Pd}]/gu, '').toUpperCase();
  return WRITTEN.test(bare) ? (bare as PairingCode) : null;
}

/** In fours, to be read and typed. */
export const shownCode = (code: PairingCode) => code.match(/.{4}/g)!.join('-');
