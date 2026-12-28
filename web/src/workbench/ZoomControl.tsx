import { IconButton, type IconName } from '../design';
import type { Action } from './api';
import { actionFor, type Pressed } from './keys';

const NOTHING_HELD: Omit<Pressed, 'key'> = { code: '', shiftKey: false, altKey: false, metaKey: false, ctrlKey: false };
const WAYS: readonly { key: string; icon: IconName; label: string }[] = [
  { key: '-', icon: 'minus', label: 'Zoom out' },
  { key: '0', icon: 'frame', label: 'Fit' },
  { key: '+', icon: 'plus', label: 'Zoom in' },
];

/** The zoom of the flat view where it can be seen. Each button does what its key does. */
export function ZoomControl({ actions }: { actions: readonly Action[] }) {
  return (
    <nav
      className="zoom-control k-bar k-ui"
      aria-label="Zoom"
      data-covers="bottom"
      data-home
      data-corner
      data-testid="zoom-control"
      onMouseDown={event => event.preventDefault()}
    >
      {WAYS.map(({ key, icon, label }) => (
        <IconButton
          key={key}
          icon={icon}
          label={label}
          keys={[key]}
          side="above-end"
          onClick={() => actionFor(actions, { key, ...NOTHING_HELD })?.run()}
        />
      ))}
    </nav>
  );
}
