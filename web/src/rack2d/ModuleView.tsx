import { memo } from 'react';
import type { Definition, Instance } from '../generated/contracts';
import type { Activate } from './anchorKeys';
import { titleStrip } from './annotations';
import type { Bounds } from './camera';
import { shownScale } from './plugs';
import { RackPanel } from './panel';

type Props = {
  instance: Instance;
  definition: Definition;
  bounds: Bounds;
  location: 'rack' | 'bench';
  rowId?: string;
  xHp?: number;
  selected: boolean;
  overlapping: boolean;
  displaced: boolean;
  /** It hangs from the hand over the rack. */
  held: boolean;
  /** How much darkness lies over it, from 0 for none. */
  dusk: number;
  /** Lies behind the stage and is only scenery. */
  behind: boolean;
  photoHref?: string;
  faceplateOpacity: number;
  labelFontMm: number;
  pendingPortId: string | null;
  chosenPortId: string | null;
  focusedControlId: string | null;
  activate: Activate;
};

/** One module in its place: the panel and the strip above it that carries its name. */
export const ModuleView = memo(
  function ModuleView({
    instance,
    definition,
    bounds,
    location,
    rowId,
    xHp,
    selected,
    overlapping,
    displaced,
    held,
    dusk,
    behind,
    photoHref,
    faceplateOpacity,
    labelFontMm,
    pendingPortId,
    chosenPortId,
    focusedControlId,
    activate,
  }: Props) {
    const scale = shownScale(bounds, definition),
      size = { ...bounds, width: bounds.width / scale, height: bounds.height / scale },
      strip = titleStrip(size);
    const label = `${definition.manufacturer} ${definition.model}, ${instance.status}${instance.locked ? ', locked' : ''}${overlapping ? ', overlaps another module' : ''}${location === 'bench' ? ', on the desk' : ''}`;
    return (
      <g
        className={`rack2d-module${selected ? ' selected' : ''}${overlapping ? ' overlap' : ''}${displaced ? ' displaced' : ''}`}
        data-testid={`rack-${location === 'rack' ? 'module' : 'bench'}-${instance.id}`}
        data-instance-id={instance.id}
        data-location={location}
        data-status={instance.status}
        data-locked={instance.locked || undefined}
        data-row-id={rowId}
        data-x-hp={xHp}
        data-overlap={overlapping || undefined}
        data-displaced={displaced || undefined}
        data-held={held || undefined}
        transform={`translate(${bounds.x} ${bounds.y})${scale === 1 ? '' : ` scale(${scale})`}`}
        role="group"
        aria-label={label}
        tabIndex={behind ? -1 : 0}
        data-behind={behind || undefined}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            activate({ on: 'panel', instanceId: instance.id }, event.shiftKey);
          }
        }}
      >
        <rect {...strip} className="rack2d-title-strip" />
        <RackPanel
          instance={instance}
          definition={definition}
          location={location}
          selected={selected}
          pendingPortId={pendingPortId}
          chosenPortId={chosenPortId}
          focusedControlId={focusedControlId}
          activate={activate}
          look={{ photoHref, faceplateOpacity, labelFontMm }}
        />
        <rect width={size.width} height={size.height} className="rack2d-dusk" fillOpacity={dusk} />
      </g>
    );
  },
  (before, after) =>
    (Object.keys(after) as (keyof Props)[]).every(key =>
      key === 'bounds' ? sameBounds(before.bounds, after.bounds) : before[key] === after[key],
    ),
);

function sameBounds(a: Bounds, b: Bounds) {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}
