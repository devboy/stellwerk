import type { Instance } from '../generated/contracts.ts';

/** What is set in a module's menu has no control on the panel and is kept under a key in `Instance.settings`. */
export type MenuSetting = { key: string; words: string };

/** Where an import found the module; nothing a musician set. */
const TECHNICAL = new Set(['source', 'sourceRow', 'sourceStartHp']);

/** A key spelled out: `ch1OutputMaximumV: 5` reads "Ch 1 output maximum 5 V". */
function spelledOut(key: string, value: string | number | boolean): string {
  const inVolts = typeof value === 'number' && /[a-z]V$/.test(key);
  const name = (inVolts ? key.slice(0, -1) : key)
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/([0-9])([A-Za-z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(' ')
    .map(word => (word === 'cv' ? 'CV' : /^[A-Z]+$/.test(word) ? word : word.toLowerCase()))
    .join(' ');
  const said = inVolts ? `${value} V` : typeof value === 'boolean' ? (value ? 'on' : 'off') : String(value);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${said}`;
}

export const menuSettings = ({ settings = {} }: Pick<Instance, 'settings'>): MenuSetting[] =>
  Object.entries(settings)
    .filter(([key]) => !TECHNICAL.has(key))
    .map(([key, value]) => ({ key, words: spelledOut(key, value) }));
