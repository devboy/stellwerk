import { memo } from 'react';
import { panelImageURL } from '../client/assetURL';
import type { DeskScene } from '../views/desk';
import type { Activate } from './anchorKeys';
import type { BoardThing } from './board';
import { RackPanel } from './panel';

type Props = {
  gear: Extract<BoardThing, { kind: 'gear' }>;
  chosen: DeskScene['chosen'];
  faceplateOpacity: number;
  devicePixelsPerMm: number;
  labelFontMm: number;
  activate: Activate;
};

/** A device: its back above its top, made of the parts modules have. */
export const GearView = memo(function GearView({
  gear: { thing, layout },
  chosen,
  faceplateOpacity,
  devicePixelsPerMm,
  labelFontMm,
  activate,
}: Props) {
  const own = chosen?.thing === thing.id ? chosen : null;
  return layout.parts.map(({ side, definition, panel, plate }) => (
    <g key={side} data-side={side}>
      <rect {...plate} rx={thing.gear.body.cornerMm || 3} className="rack2d-gear-body" fill={thing.gear.body.color} />
      <g transform={`translate(${panel.x} ${panel.y})`}>
        <RackPanel
          instance={{ id: side, definitionId: definition.id, status: 'owned', values: { ...thing.values } }}
          definition={definition}
          location="bench"
          selected
          pendingPortId={null}
          chosenPortId={own?.on === 'jack' ? own.id : null}
          focusedControlId={own?.on === 'control' ? own.id : null}
          activate={activate}
          look={{ photoHref: panelImageURL(definition, devicePixelsPerMm), faceplateOpacity, labelFontMm }}
        />
      </g>
    </g>
  ));
});
