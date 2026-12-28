import { Icon, type IconName } from './icons';
import './keys.css';

const DRAWN: Partial<Record<string, IconName>> = {
  '⌘': 'command',
  '⇧': 'shift',
  '⌥': 'option',
  '⌫': 'erase',
  '↵': 'enter',
};
const SPOKEN: Partial<Record<string, string>> = {
  '⌘': 'Command',
  '⇧': 'Shift',
  '⌥': 'Option',
  '⌫': 'Delete',
  '↵': 'Enter',
  '←': 'Left',
  '→': 'Right',
  '↑': 'Up',
  '↓': 'Down',
};

/** A chord as key caps, one per key, named as on the keyboard. */
export function Keys({ names }: { names: readonly string[] }) {
  return (
    <span className="k-keys">
      {names.map(name => {
        const drawn = DRAWN[name],
          spoken = SPOKEN[name],
          cap = drawn ? <Icon name={drawn} size={14} /> : name;
        return (
          <kbd key={name} data-key={name}>
            {spoken ? (
              <>
                <span aria-hidden="true">{cap}</span>
                <span className="k-unseen">{spoken}</span>
              </>
            ) : (
              cap
            )}
          </kbd>
        );
      })}
    </span>
  );
}
