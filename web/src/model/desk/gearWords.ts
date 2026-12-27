/** How devices are sorted and searched, in the words a musician has for them. */
import type { Gear } from '../../generated/contracts.ts';

type Kind = NonNullable<Gear['kind']>[number];

const KIND_WORDS: Readonly<Record<Kind, string>> = {
  synth: 'synth synthesizer',
  'drum-machine': 'drum machine drums',
  sampler: 'sampler',
  sequencer: 'sequencer',
  groovebox: 'groovebox',
  mixer: 'mixer',
  effect: 'effect fx',
  interface: 'interface audio midi',
  controller: 'controller',
  recorder: 'recorder',
  clock: 'clock',
  utility: 'utility',
};

/** All a device is found by. */
export const gearWords = ({ manufacturer, model, description, kind = [] }: Gear) =>
  [manufacturer, model, description, ...kind.map(word => KIND_WORDS[word])].join(' ');

/** Without what nobody types: "tr8" finds the TR-8S. */
const plain = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '');

/** Whether every word that is sought is somewhere in the text. */
export function matches(text: string, sought: string): boolean {
  const all = plain(text);
  return plain(sought)
    .split(/\s+/)
    .every(word => all.includes(word));
}

export const soughtGear = (gear: readonly Gear[], sought: string): Gear[] =>
  gear.filter(device => matches(gearWords(device), sought));

const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });

/** The devices of each maker together, makers and their devices in the order of the alphabet. */
export function byMaker(gear: readonly Gear[]): [maker: string, devices: Gear[]][] {
  const makers = new Map<string, Gear[]>();
  for (const device of [...gear].sort((a, b) => byName(a.model, b.model)))
    makers.set(device.manufacturer, [...(makers.get(device.manufacturer) ?? []), device]);
  return [...makers].sort(([a], [b]) => byName(a, b));
}
