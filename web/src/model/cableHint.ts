/**
 * What deserves a second look before a cable is patched: only a connection that is wrong. In a rack, control signals are
 * interchangeable by design (an LFO clocks things, a gate opens a VCA). It never stands in the way.
 */
import type { Port } from '../generated/contracts.ts';
import { isMidi, plugOf } from './cableWords.ts';
import { portNoun } from './leads.ts';

/** A MIDI jack as in "clock / MIDI" also takes or gives something else. */
const onlyMidi = (port: Port) => isMidi(port) && !port.signal!.includes('/');

export function cableHint(source: Port | undefined, target: Port | undefined): string | null {
  if (source?.direction === 'out' && target?.direction === 'out')
    return `unusual: both ${portNoun(source)}s are outputs`;
  if (source?.direction === 'in' && target?.direction === 'in') return `unusual: both ${portNoun(source)}s are inputs`;
  if (source?.direction === 'in' || target?.direction === 'out') return `check the ${portNoun(source)} directions`;
  if (!source?.signal || !target?.signal) return null;
  const linked = [source, target].every(port => plugOf(port) === 'HDMI');
  if (linked && source.signal !== target.signal) return 'these two speak different links';
  // A USB socket that does not say MIDI may well carry it.
  if ([source, target].every(port => plugOf(port) === 'USB')) return null;
  if (isMidi(source) && isMidi(target)) {
    const types = [source.midiType, target.midiType];
    return types.includes('A') && types.includes('B') ? 'type A into type B: the adapter has to cross them' : null;
  }
  return onlyMidi(source) || onlyMidi(target) ? 'one end is MIDI, the other is not' : null;
}
