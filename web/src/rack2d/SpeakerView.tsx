import { memo } from 'react';
import { jackGlyph } from './glyphs';
import { handleAnchorKey, type Activate } from './anchorKeys';
import type { GearPart } from './gearLayout';
import { OutlineShape } from './OutlineShape';
import { outlinesOf } from './outlines';
import { SPEAKER_MM } from './speakers';

const { width, height } = SPEAKER_MM;
/** The woofer and the tweeter above it, and how far around the jack a click still counts. */
const WOOFER = { y: 92, radius: 40 },
  TWEETER = { y: 30, radius: 14 },
  REACH_MM = 17;

/** A speaker from the front: its cabinet, two cones, the input and its side's name. */
export const SpeakerView = memo(function SpeakerView({
  part: { side, definition, panel },
  chosen,
  activate,
}: {
  part: GearPart;
  chosen: boolean;
  activate: Activate;
}) {
  const port = definition.ports[0]!,
    outline = outlinesOf(definition).ports.get(port.id)!;
  return (
    <g transform={`translate(${panel.x} ${panel.y})`}>
      <g className="rack2d-panel-instance" data-instance-id={side}>
        <rect width={width} height={height} rx="8" className="rack2d-speaker" />
        {[WOOFER, TWEETER].map(({ y, radius }) => (
          <g key={y} transform={`translate(${width / 2} ${y})`}>
            <circle r={radius} className="rack2d-speaker-surround" />
            <circle r={radius * 0.78} className="rack2d-speaker-cone" />
            <circle r={radius * 0.3} className="rack2d-speaker-cap" />
          </g>
        ))}
        <text x={width - 14} y={port.yMm + 5} className="rack2d-speaker-name">
          {port.label}
        </text>
        <g
          className={`rack2d-anchor rack2d-port${chosen ? ' chosen' : ''}`}
          data-anchor-id={port.id}
          data-anchor-x-mm={port.xMm}
          data-anchor-y-mm={port.yMm}
          data-testid={`rack-port-speakers-${port.id}`}
          role="button"
          tabIndex={0}
          aria-label={`Speakers, ${port.label}`}
          transform={`translate(${port.xMm} ${port.yMm})`}
          onKeyDown={event => handleAnchorKey(event, { on: 'jack', instanceId: side, id: port.id }, activate)}
        >
          <circle r={REACH_MM} fill="transparent" />
          <g pointerEvents="none">{jackGlyph(outline.body)}</g>
          <OutlineShape outline={outline.highlight} />
        </g>
      </g>
    </g>
  );
});
