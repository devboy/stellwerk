/**
 * Numbers that look like chance and come out the same every time for the same seed, from 0 up to 1 (mulberry32, a name
 * hashed by FNV-1a into its state).
 */
export function seeded(seed: string | number): () => number {
  let state = 2166136261;
  if (typeof seed === 'number') state = seed | 0;
  else for (const letter of seed) state = Math.imul(state ^ letter.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
