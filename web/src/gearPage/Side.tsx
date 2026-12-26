import type { Definition, Instance } from '../generated/contracts';
import { HP_MM } from '../generated/contracts';
import { panelAssetURL } from '../client/assets';
import { pianoKeys } from '../hardware/pianoKeys';
import { outlinesOf } from '../rack2d/outlines';
import { OutlineShape } from '../rack2d/OutlineShape';
import { RackPanel } from '../rack2d/panel';
import type { GearValues } from '../rack3d/gear/object';

const MARGIN = 14;
const round = (value: number) => Number(value.toFixed(1));

/** The side as the app's 2D view shows it. */
export function DrawnSide({ definition, values }: { definition: Definition; values: GearValues }) {
  const instance: Instance = {
    id: definition.id,
    definitionId: definition.id,
    status: 'owned',
    values: values ?? {},
    rotationDeg: 0,
  };
  return (
    <svg className="rack2d drawn" viewBox={`0 0 ${definition.hp * HP_MM} ${definition.panelHeightMm}`}>
      <RackPanel
        instance={instance}
        definition={definition}
        look={{ photoHref: panelAssetURL(definition), faceplateOpacity: 1, labelFontMm: 0 }}
        location="bench"
        selected={false}
        pendingPortId={null}
        chosenPortId={null}
        focusedControlId={null}
        activate={() => undefined}
      />
    </svg>
  );
}

function Measure({
  along,
  text,
  from,
  to,
  at,
}: {
  along: 'x' | 'y';
  text: string;
  from: number;
  to: number;
  at: number;
}) {
  const middle = (from + to) / 2;
  return (
    <g className="measure">
      <path
        d={
          along === 'x'
            ? `M${from} ${at}H${to}M${from} ${at - 1.5}v3M${to} ${at - 1.5}v3`
            : `M${at} ${from}V${to}M${at - 1.5} ${from}h3M${at - 1.5} ${to}h3`
        }
      />
      <text
        x={along === 'x' ? middle : at}
        y={along === 'x' ? at : middle}
        transform={along === 'y' ? `rotate(-90 ${at} ${middle})` : undefined}
        dy={-1.6}
      >
        {text}
      </text>
    </g>
  );
}

/** What the data alone says: every outline, where jacks are from the left and the top edge, and how large it all is. */
export function MeasuredSide({ definition }: { definition: Definition }) {
  const width = definition.hp * HP_MM,
    height = definition.panelHeightMm,
    { ports, controls } = outlinesOf(definition);
  return (
    <svg className="measured" viewBox={`${-MARGIN} ${-MARGIN} ${width + MARGIN * 2} ${height + MARGIN * 2}`}>
      <rect width={width} height={height} />
      {(definition.screens ?? []).map(({ x, y, width: across, height: down }) => (
        <rect key={`${x} ${y}`} x={x} y={y} width={across} height={down} />
      ))}
      {(definition.keyboard ? pianoKeys(definition.keyboard) : []).map(({ x, y, width: across, length }) => (
        <rect key={x} x={x - across / 2} y={y} width={across} height={length} />
      ))}
      {[...ports, ...controls].map(([id, { xMm, yMm, body }]) => (
        <g key={id} transform={`translate(${xMm} ${yMm})`}>
          <OutlineShape outline={body} />
          <text dy={0.7}>{id}</text>
        </g>
      ))}
      <Measure along="x" text={`${round(width)} mm`} from={0} to={width} at={-7} />
      <Measure along="y" text={`${round(height)} mm`} from={0} to={height} at={-7} />
      {[...new Set(definition.ports.map(({ xMm }) => xMm))].map(x => (
        <text key={x} className="measure" x={x} y={height + 5}>
          {round(x)}
        </text>
      ))}
      {[...new Set(definition.ports.map(({ yMm }) => yMm))].map(y => (
        <text key={y} className="measure" x={width + 6} y={y + 0.7}>
          {round(y)}
        </text>
      ))}
    </svg>
  );
}
