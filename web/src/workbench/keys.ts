import type { Selection } from '../model/selection.ts';
import type { Action } from './api.ts';

const onMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export type Pressed = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey'>;

/** Whether the keys pressed are this chord. Letters go by what is printed on the key, digits with Shift by their place. */
export function matches(chord: string, event: Pressed): boolean {
  const parts = chord.toLowerCase().split('+'),
    wanted = parts.at(-1) || '+',
    shift = parts.includes('shift'),
    mod = parts.includes('mod'),
    alt = parts.includes('alt');
  if (
    alt !== event.altKey ||
    mod !== (onMac ? event.metaKey : event.ctrlKey) ||
    (onMac ? event.ctrlKey : event.metaKey)
  )
    return false;
  const pressed = event.key === ' ' ? 'space' : event.key.toLowerCase(),
    digit = /^digit(\d)$/i.exec(event.code)?.[1];
  // Some layouts need Shift to type a digit, so a digit counts by what it types, and one with Shift by its place.
  if (/^\d$/.test(wanted)) return shift ? event.shiftKey && digit === wanted && pressed !== wanted : pressed === wanted;
  // Signs such as ? need Shift on some keyboards and not on others.
  const isSign = wanted.length === 1 && !/[a-z]/.test(wanted);
  return pressed === wanted && (isSign || shift === event.shiftKey);
}

const NAMES: Record<string, string> = {
  mod: onMac ? '⌘' : 'Ctrl',
  shift: onMac ? '⇧' : 'Shift',
  alt: onMac ? '⌥' : 'Alt',
  escape: 'Esc',
  enter: '↵',
  delete: onMac ? '⌫' : 'Del',
  backspace: '⌫',
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  space: 'Space',
  tab: 'Tab',
};

/** The keys of a chord as they are written on a keyboard. */
export const keyNames = (chord: string): string[] =>
  (chord === '+' ? ['+'] : chord.split('+')).map(part => NAMES[part.toLowerCase()] ?? part.toUpperCase());

/** Whether the keyboard belongs to a text field right now. */
export const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest(
    'input:not([type=checkbox], [type=radio], [type=range], [type=button]), textarea, select, [contenteditable]',
  );

/** The action a key press asks for: the first possible one with this chord. */
export function actionFor(actions: readonly Action[], event: Pressed): Action | undefined {
  return actions.find(({ keys, when }) => keys?.some(chord => matches(chord, event)) && (!when || when()));
}

/** How many hints are offered at most. Selected modules have more that can be done with them. */
const HINTS = 4,
  HINTS_ON_MODULES = 8;

/** What the hint line offers now, in a fixed order. Where there is no room, the line drops the last ones. */
export const hintsOf = (actions: readonly Action[], selected: Selection['kind'] = 'nothing') =>
  actions
    .filter(({ hint, when }) => hint && (!when || when()))
    .sort((a, b) => a.hint!.rank - b.hint!.rank)
    .slice(0, selected === 'modules' ? HINTS_ON_MODULES : HINTS);

const OPERATES = new Set(['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

/** Whether this key operates the button, link or list that has the focus, and nothing else. Enter does nothing to a radio button. */
export const operatesFocus = (event: KeyboardEvent) =>
  OPERATES.has(event.key) &&
  !event.metaKey &&
  !event.ctrlKey &&
  event.target instanceof Element &&
  !(event.key === 'Enter' && event.target.matches('input[type=radio]')) &&
  !!event.target.closest('button, a, summary, input, [role=option], [role=menuitem], [role=listbox], [role=slider]');
