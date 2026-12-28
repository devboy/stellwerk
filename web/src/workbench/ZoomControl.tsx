import { IconButton, type IconName } from '../design';
import type { Action } from './api';

const WAYS: readonly { ids: readonly string[]; icon: IconName; label: string }[] = [
  { ids: ['view.further'], icon: 'minus', label: 'Zoom out' },
  // A desk has its own way of fitting; a lone rack has the rack's.
  { ids: ['desk.frame', 'view.rack'], icon: 'frame', label: 'Fit this rack' },
  { ids: ['view.closer'], icon: 'plus', label: 'Zoom in' },
];

/**
 * The zoom of the flat view where it can be seen. Each button runs its action itself, whatever the keys mean just now:
 * with a cable in hand 0 is a colour, and the button still fits.
 */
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
      {WAYS.map(({ ids, icon, label }) => {
        const action = ids.flatMap(id => actions.find(action => action.id === id) ?? [])[0];
        return (
          <IconButton
            key={label}
            icon={icon}
            // On a desk fitting goes to and fro, and says where to next.
            // A bare desk has nothing to fit yet, and no rack to speak of.
            label={action?.id === 'desk.frame' ? action.title : action || icon !== 'frame' ? label : 'Fit everything'}
            // The key is named only while it does the same.
            keys={action?.when?.() === false ? undefined : action?.keys?.slice(0, 1)}
            side="above-end"
            onClick={action?.run}
          />
        );
      })}
    </nav>
  );
}
