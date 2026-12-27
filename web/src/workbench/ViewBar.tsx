import { Choice, IconButton } from '../design';
import type { View, Workbench } from './api';
import { keyNames } from './keys';

/** The few controls that are always of use: how the rack is shown, and the way to search, display and keys. */
export function ViewBar({ workbench: { view, setView, openSheet } }: { workbench: Workbench }) {
  return (
    <nav className="top-right k-bar" aria-label="View" data-covers="top" data-home>
      <span data-key="V">
        <Choice<View>
          label="View"
          value={view}
          options={[
            { value: '2D', label: '2D' },
            { value: '3D', label: '3D' },
          ]}
          onChange={setView}
        />
      </span>
      <span data-key="⌘K" data-testid="open-search">
        <IconButton icon="search" label="Search" keys={keyNames('mod+k')} onClick={() => openSheet('search')} />
      </span>
      <span data-testid="open-display">
        <IconButton icon="settings" label="Display" onClick={() => openSheet('display')} />
      </span>
      <span data-key="?" data-testid="open-keys">
        <IconButton icon="keyboard" label="Keys" keys={['?']} onClick={() => openSheet('keys')} />
      </span>
    </nav>
  );
}
