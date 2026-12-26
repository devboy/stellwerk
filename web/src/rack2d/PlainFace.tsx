import { memo } from 'react';
import type { Definition, Instance } from '../generated/contracts';
import { blankFace, blankNames } from '../views/blankFace';
import { panelScrews } from '../hardware/panelScrews';
import { panelPoint } from '../hardware/panelPoint';
import { distinctLabels } from '../model/jackName';
import { labelWidthMm, ANCHOR_LABEL_FONT_MM } from './labelLayout';
import { wrapWords } from './plainText';
import { moduleSize } from './rackLayout';

const NAME_MM = 5;
const JACK_MM = 5.5;
const MARGIN_MM = 3;

const widthAt = (fontMm: number) => (text: string) => (labelWidthMm(text) * fontMm) / ANCHOR_LABEL_FONT_MM;

/** The blank panel of a module that is not there: its screws, and calmly what is missing. */
function Missing({ instance, definition }: { instance: Instance; definition: Definition }) {
  const { upright, xMm, yMm, lines } = blankFace(definition),
    { xMm: x, yMm: y } = panelPoint(instance, definition, { xMm, yMm });
  return (
    <>
      {panelScrews(definition).map(screw => (
        <g key={`${screw.x}:${screw.y}`} className="rack2d-screw" transform={`translate(${screw.x} ${screw.y})`}>
          <circle r="2.4" />
          <path d="M-1.6 0H1.6" transform="rotate(35)" />
        </g>
      ))}
      {blankNames(
        definition,
        definition.ports.map(port => panelPoint(instance, definition, port)),
      ).map((name, index) => (
        <text key={index} x={name.x} y={name.y} fontSize={name.sizeMm} style={{ textAnchor: name.anchor }}>
          {name.text}
        </text>
      ))}
      <g transform={`translate(${x} ${y})${upright ? ' rotate(-90)' : ''}`}>
        {lines.map(line => (
          <text key={line.offsetMm} y={line.offsetMm} fontSize={line.sizeMm}>
            {line.text}
          </text>
        ))}
      </g>
    </>
  );
}

/** The front of gear that has no artwork at all: its name, and what each jack is. */
export const PlainFace = memo(function PlainFace({
  instance,
  definition,
}: {
  instance: Instance;
  definition: Definition;
}) {
  const { width } = moduleSize(definition),
    labels = distinctLabels(definition.ports.map(port => port.label));
  return (
    <g className="rack2d-plain-face">
      {definition.standIn ? (
        <Missing instance={instance} definition={definition} />
      ) : (
        <>
          {wrapWords(definition.model, width - MARGIN_MM * 2, widthAt(NAME_MM)).map((line, index) => (
            <text key={index} x={width / 2} y={MARGIN_MM + NAME_MM * (1 + index * 1.2)} fontSize={NAME_MM}>
              {line}
            </text>
          ))}
          {definition.ports.map((port, index) => {
            const { xMm, yMm } = panelPoint(instance, definition, port);
            return (
              <text key={port.id} x={xMm} y={yMm - 6} fontSize={JACK_MM}>
                {labels[index]}
              </text>
            );
          })}
        </>
      )}
    </g>
  );
});
