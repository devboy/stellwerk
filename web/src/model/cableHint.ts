/**
 * What deserves a second look before a cable is patched. In a rack, control signals are interchangeable by design (an
 * LFO clocks things, a gate opens a VCA), so a hint speaks only where something will not work, can be harmed or stays
 * silent. It never stands in the way.
 */
import type { Port } from '../generated/contracts.ts';
import { isMidi, plugOf } from './cableWords.ts';

/** A jack and whether it is on a device or the speakers, not on a module in a rack. */
export type HintEnd = { port: Port | undefined; device?: boolean };

/** What a jack's signal names, as in "audio / gate". */
const kinds = ({ signal = '' }: Port) =>
  signal
    .toLowerCase()
    .split('/')
    .map(part => part.trim());
const carries = (port: Port, ...named: string[]) => kinds(port).some(kind => named.includes(kind));
const audio = (port: Port) => carries(port, 'audio', 'noise');
const control = (port: Port) => carries(port, 'cv', 'pitch cv', 'pitch', 'gate', 'trigger', 'clock', 'sync', 'reset');

/** Sockets of line level gear. A device's small jack may work at either level, so nothing is said of it. */
const LINE_SOCKETS: readonly string[] = ['6.35', 'combo', 'rca', 'xlr'];
const atLineLevel = ({ socket }: Port) => !!socket && LINE_SOCKETS.includes(socket);
const atModularLevel = (port: Port, device: boolean) => !device && !atLineLevel(port);

/** The inputs that are made for far less than line level, by what they are labelled. */
const SMALL_INPUTS: readonly [RegExp, string][] = [
  [/\bmic\b/i, 'a mic input expects far less than this: it will clip'],
  [/\bphono\b/i, 'a phono input is for a turntable: this will distort'],
];

function levelHint(source: Port, target: Port, fromDevice: boolean, toDevice: boolean): string | null {
  const modular = atModularLevel(source, fromDevice),
    line = atLineLevel(source) && audio(source) && !control(source);
  if (atLineLevel(target) && audio(target) && !control(target)) {
    const small = SMALL_INPUTS.find(([label]) => label.test(target.label));
    if (small && !small[0].test(source.label) && (line || (modular && audio(source)))) return small[1];
    if (!modular) return null;
    if (audio(source)) return 'modular level into a line input: turn it down first';
    return control(source) ? 'a control voltage into an audio input: it can damage speakers' : null;
  }
  return line && atModularLevel(target, toDevice) ? 'line level is quiet in the rack: give it gain first' : null;
}

export function cableHint(
  { port: source, device: fromDevice = false }: HintEnd,
  { port: target, device: toDevice = false }: HintEnd,
): string | null {
  if (source?.direction === 'out' && target?.direction === 'out') return 'unusual: both jacks are outputs';
  if (source?.direction === 'in' && target?.direction === 'in') return 'unusual: both jacks are inputs';
  if (source?.direction === 'in' || target?.direction === 'out') return 'check the jack directions';
  if (!source?.signal || !target?.signal) return null;
  const both = (test: (port: Port) => boolean) => test(source) && test(target),
    either = (test: (port: Port) => boolean) => test(source) || test(target);
  if (both(port => plugOf(port) === 'HDMI') && source.signal !== target.signal)
    return 'these two speak different links';
  // A USB socket that does not say MIDI may well carry it.
  if (both(port => plugOf(port) === 'USB')) return null;
  if (isMidi(source) !== isMidi(target)) {
    const midi = isMidi(source) ? source : target;
    // "clock / MIDI" also takes or gives a plain clock.
    if (!control(midi)) return 'one end is MIDI, the other is not';
  }
  if (both(isMidi)) {
    const types = [source.midiType, target.midiType];
    return types.includes('A') && types.includes('B') ? 'type A into type B: the adapter has to cross them' : null;
  }
  if (either(port => carries(port, 'i2c')) && !both(port => carries(port, 'i2c'))) return 'I2C only talks to I2C';
  if (either(port => carries(port, 'din sync')) && !both(port => carries(port, 'din sync')))
    return 'DIN sync is not a plain clock: it needs a breakout cable';
  if (carries(target, 'footswitch') && !carries(source, 'footswitch'))
    return 'a footswitch jack wants a switch, not a signal';
  return levelHint(source, target, fromDevice, toDevice);
}
