/** What a cable between two jacks is called, what plugs into them, and what deserves a second look. */
import type { Port } from '../generated/contracts.ts';

/** MIDI is one of the things a jack's signal names, as in "clock / MIDI" or "USB / MIDI". */
export const isMidi = ({ signal = '' }: Pick<Port, 'signal'>) => signal.split('/').some(part => part.trim() === 'MIDI');

type Socket = NonNullable<Port['socket']>;
const PLUGS: Readonly<Record<Socket, string>> = {
  '6.35': '6.35',
  combo: '6.35',
  rca: 'RCA',
  bnc: 'BNC',
  xlr: 'XLR',
  din: 'MIDI DIN',
  'din-ring': 'MIDI DIN',
  'usb-a': 'USB',
  'usb-b': 'USB',
  'usb-c': 'USB',
  'usb-mini': 'USB',
  'usb-micro': 'USB',
  hdmi: 'HDMI',
  'hdmi-mini': 'HDMI',
  toslink: 'optical',
};
/** Plugs whose cable carries its own kind of data, so that nothing else goes into them. */
const ALONE: readonly string[] = ['USB', 'HDMI', 'optical'];
/** The plug of a port that says no socket: the 3.5 mm one of the rack, of modules and devices alike. */
export const DEFAULT_PLUG = '3.5';
export const plugOf = ({ socket }: Port) => (socket ? PLUGS[socket] : DEFAULT_PLUG);

/** Which of the many USB plugs an end takes. */
const USB_ENDS: Readonly<Partial<Record<Socket, string>>> = {
  'usb-a': 'USB-A',
  'usb-b': 'USB-B',
  'usb-c': 'USB-C',
  'usb-mini': 'Mini USB',
  'usb-micro': 'Micro USB',
};
/** "USB-C to USB-A", "HDMI, mini to full size": the cables whose ends differ in shape and not in what they carry. */
function dataWords(from: Port, to: Port): string | null {
  if (plugOf(from) === 'HDMI' && plugOf(to) === 'HDMI') {
    const [a, b] = [from, to].map(port => (port.socket === 'hdmi-mini' ? 'mini' : 'full'));
    return a === b ? `${a === 'mini' ? 'Mini ' : ''}HDMI` : `HDMI, ${a} to ${b} size`;
  }
  const [a, b] = [from, to].map(port => port.socket && USB_ENDS[port.socket]);
  if (!a || !b) return null;
  return a === b ? a : `${a} to ${b}`;
}

const TYPES = { A: ' type A', B: ' type B', switchable: ', type A or B', both: ', type A or B' } as const;

/** A MIDI end says how a small or large jack is wired, as far as that is known. */
function midiPlug(port: Port): string {
  const plug = (port.socket && USB_ENDS[port.socket]) || plugOf(port);
  if (plug === 'MIDI DIN') return 'DIN';
  if (!/^[\d.]+$/.test(plug)) return plug;
  return `${plug} mm TRS${port.midiType ? TYPES[port.midiType] : ''}`;
}

/**
 * "MIDI, DIN to 3.5 mm TRS type A" for MIDI, "3.5 to 6.35 mm" where the two ends of anything else take different plugs,
 * else null.
 */
export function cableWords(from: Port, to: Port): string | null {
  if (isMidi(from) || isMidi(to)) {
    const [a, b] = [midiPlug(from), midiPlug(to)];
    return `MIDI, ${a === b ? a : `${a} to ${b}`}`;
  }
  const data = dataWords(from, to);
  if (data) return data;
  const a = plugOf(from),
    b = plugOf(to);
  if (a === b) return null;
  return `${a} to ${b}${[a, b].every(plug => /^[\d.]+$/.test(plug)) ? ' mm' : ''}`;
}

/** Why no cable goes between these two jacks, or null. Unusual pairs work; only a plug of digital data doesn't. */
export function unpluggable(from: Port, to: Port): string | null {
  const a = plugOf(from),
    b = plugOf(to),
    alone = a === b ? undefined : [a, b].find(plug => ALONE.includes(plug));
  return alone ? `${alone} only goes into ${alone}` : null;
}

/** A cable from a jack to another does the usual thing: not both ins and not both outs. */
export const usualPair = (from: Port, to: Port) =>
  !(from.direction === to.direction && (from.direction === 'in' || from.direction === 'out'));

/** What a jack's signal stands for: pitch is a CV, and triggers and clocks are gates. */
const signalFamilies = (signal: string) =>
  signal
    .toLowerCase()
    .split('/')
    .map(part =>
      part
        .trim()
        .replace('pitch cv', 'cv')
        .replace(/^(trigger|clock)$/, 'gate'),
    );

/** What deserves a second look before patching a cable physically, or null. It never stands in the way. */
export function cableHint(source: Port | undefined, target: Port | undefined): string | null {
  if (source?.direction === 'out' && target?.direction === 'out') return 'unusual: both jacks are outputs';
  if (source?.direction === 'in' && target?.direction === 'in') return 'unusual: both jacks are inputs';
  if (source?.direction === 'in' || target?.direction === 'out') return 'check the jack directions';
  if (!source?.signal || !target?.signal) return null;
  const linked = [source, target].every(port => plugOf(port) === 'HDMI');
  if (linked && source.signal !== target.signal) return 'these two speak different links';
  // A USB socket that does not say MIDI may well carry it.
  if ([source, target].every(port => plugOf(port) === 'USB')) return null;
  if (isMidi(source) || isMidi(target)) {
    if (!isMidi(source) || !isMidi(target)) return 'one end is MIDI, the other is not';
    const types = [source.midiType, target.midiType];
    return types.includes('A') && types.includes('B') ? 'type A into type B: the adapter has to cross them' : null;
  }
  const taken = signalFamilies(target.signal);
  return signalFamilies(source.signal).some(kind => taken.includes(kind))
    ? null
    : `check levels: ${source.signal} → ${target.signal}`;
}
