/**
 * What deserves a second look before a cable is patched. In a rack, control signals are interchangeable by design (an
 * LFO clocks things, a gate opens a VCA), so a hint speaks only where something will not work, can be harmed or stays
 * silent. It never stands in the way.
 */
import type { Definition, Port } from '../generated/contracts.ts';
import { isMidi, plugOf } from './cableWords.ts';

/**
 * What a jack is on, which tells how far its level is known. A module made to connect the rack to the outside may have
 * any level; a device or the speakers say it by their sockets.
 */
export type Host = 'module' | 'interface' | 'device';
export type HintEnd = { port: Port | undefined; host?: Host };

export const moduleHost = (definition: Pick<Definition, 'does'> | undefined): Host =>
  definition?.does?.includes('connection') ? 'interface' : 'module';

/** What a jack's signal names, as in "audio / gate". */
const kinds = ({ signal = '' }: Port) =>
  signal
    .toLowerCase()
    .split('/')
    .map(part => part.trim());
const carries = (port: Port, ...named: string[]) => kinds(port).some(kind => named.includes(kind));
const audio = (port: Port) => carries(port, 'audio', 'noise');
const control = (port: Port) => carries(port, 'cv', 'pitch cv', 'pitch', 'gate', 'trigger', 'clock', 'sync', 'reset');

/** Sockets of line level gear. */
const LINE_SOCKETS: readonly string[] = ['6.35', 'combo', 'rca', 'xlr'];
/** What a module labels like this may well be at line level. */
const OUTWARD = /\b(main|master|line|phones|headphones?)\b/i;

/** The level of a jack, or null where nothing tells it. */
function levelOf({ level, socket, label }: Port, host: Host): NonNullable<Port['level']> | null {
  if (level) return level;
  if (socket && LINE_SOCKETS.includes(socket)) return 'line';
  return host === 'module' && !OUTWARD.test(label) ? 'modular' : null;
}

/** The inputs that are made for far less than line level, by what they are labelled. */
const SMALL_INPUTS: readonly [RegExp, string][] = [
  [/\bmic\b/i, 'a mic input expects far less than this: it will clip'],
  [/\bphono\b/i, 'a phono input is for a turntable: this will distort'],
];

/** Speaks only where both levels are known and differ. */
function levelHint(source: Port, target: Port, from: Host, to: Host): string | null {
  const sent = levelOf(source, from),
    taken = levelOf(target, to);
  if (!sent || !taken) return null;
  const small = SMALL_INPUTS.find(([label]) => label.test(target.label));
  if (small && audio(source) && !small[0].test(source.label)) return small[1];
  if (sent === taken) return null;
  const onlyAudio = (port: Port) => audio(port) && !control(port);
  if (taken === 'modular') return onlyAudio(source) ? 'line level is quiet in the rack: give it gain first' : null;
  if (!onlyAudio(target)) return null;
  if (audio(source)) return 'modular level into a line input: turn it down first';
  return control(source) ? 'a control voltage into an audio input: it can damage speakers' : null;
}

export function cableHint(
  { port: source, host: from = 'module' }: HintEnd,
  { port: target, host: to = 'module' }: HintEnd,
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
  return levelHint(source, target, from, to);
}
