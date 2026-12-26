import { memo } from 'react';
import { jackGlyph } from './glyphs';
import { handleAnchorKey, type Activate } from './anchorKeys';
import type { GearPart } from './gearLayout';
import { OutlineShape } from './OutlineShape';
import { outlinesOf } from './outlines';
import { SPEAKER_MM } from './speakers';

const { width, height } = SPEAKER_MM;
/** The woofer, the tweeter above it and the slot of the port below, and how far around the jack a click still counts. */
const WOOFER = { y: 100, radius: 42 },
  TWEETER = { y: 36, radius: 19 },
  SLOT = { y: 163, width: 62, height: 11 },
  REACH_MM = 17;
/** Flat behind the desk's edge, with the sides and top of a curved front. */
const FRONT = `M14 0H${width - 14}Q${width} 0 ${width} 16Q${width + 3} ${height / 2} ${width} ${height - 16}Q${width} ${height} ${width - 14} ${height}H14Q0 ${height} 0 ${height - 16}Q-3 ${height / 2} 0 16Q0 0 14 0Z`;

/** A speaker from the front: its curved cabinet, two cones, the port, the input and its side's name. */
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
        <path d={FRONT} className="rack2d-speaker" />
        <g transform={`translate(${width / 2} ${WOOFER.y})`}>
          <circle r={WOOFER.radius} className="rack2d-speaker-surround" />
          <circle r={WOOFER.radius * 0.78} className="rack2d-speaker-cone" />
          <circle r={WOOFER.radius * 0.6} className="rack2d-speaker-weave" />
          <circle r={WOOFER.radius * 0.4} className="rack2d-speaker-weave" />
          <circle r={WOOFER.radius * 0.24} className="rack2d-speaker-cap" />
        </g>
        <g transform={`translate(${width / 2} ${TWEETER.y})`}>
          <circle r={TWEETER.radius} className="rack2d-speaker-surround" />
          <circle r={TWEETER.radius * 0.45} className="rack2d-speaker-cap" />
          <circle cx={TWEETER.radius + 12} r="1.6" className="rack2d-speaker-light" />
        </g>
        <rect
          x={(width - SLOT.width) / 2}
          y={SLOT.y - SLOT.height / 2}
          width={SLOT.width}
          height={SLOT.height}
          rx={SLOT.height / 2}
          className="rack2d-speaker-slot"
        />
        <text x={width - 5} y={port.yMm + 5} className="rack2d-speaker-name">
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
