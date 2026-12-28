import { rimStyle } from '../../model/cableColor.ts';
import type { PublicPanel, PublicPatch, Shape } from './publicPatch.ts';

const viewBox = ({ x, y, width, height }: PublicPatch['rack']['box']) => `${x} ${y} ${width} ${height}`;

function Part({ shape }: { shape: Shape }) {
  if (shape.kind === 'slot')
    return (
      <rect
        className="slot"
        x={shape.x}
        y={shape.y}
        width={shape.width}
        height={shape.height}
        rx="1"
        transform={
          shape.turn ? `rotate(${shape.turn} ${shape.x + shape.width / 2} ${shape.y + shape.height / 2})` : undefined
        }
      />
    );
  const { kind, x, y, radius } = shape;
  if (kind === 'jack')
    return (
      <>
        <circle className="nut" cx={x} cy={y} r={radius} />
        <circle className="hole" cx={x} cy={y} r={radius * 0.46} />
      </>
    );
  if (kind === 'pin')
    return (
      <>
        <circle className="hole" cx={x} cy={y} r={radius} />
        <circle className="nut" cx={x} cy={y} r={radius * 0.5} />
      </>
    );
  if (kind === 'screw') return <circle className="screw" cx={x} cy={y} r={radius} />;
  if (kind === 'button') return <circle className="button" cx={x} cy={y} r={radius * 0.8} />;
  return (
    <>
      <circle className={kind} cx={x} cy={y} r={radius} />
      {kind === 'knob' && <path className="pointer" d={`M${x} ${y - radius * 0.35}V${y - radius * 0.85}`} />}
    </>
  );
}

/** A name fits if it takes about half its height per letter. */
const nameSize = (name: string, width: number) => Math.min(6.2, (width - 3) / Math.max(1, name.length) / 0.56);

function Panel({ panel }: { panel: PublicPanel }) {
  const { x, y, width, height, shade, turned, shapes, name, picture, blank } = panel,
    size = name ? nameSize(name, width) : 0;
  return (
    <g transform={`translate(${x} ${y})`} className={name ? 'panel used' : 'panel'}>
      <g transform={turned ? `rotate(180 ${width / 2} ${height / 2})` : undefined}>
        <rect className={shade} width={width} height={height} rx="0.8" />
        {picture === null ? (
          shapes.map((shape, index) => <Part key={index} shape={shape} />)
        ) : (
          <image href={`panels/${picture + 1}.jpg`} width={width} height={height} preserveAspectRatio="none" />
        )}
      </g>
      {blank && (
        <g
          className="words"
          transform={`translate(${turned ? width - blank.xMm : blank.xMm} ${turned ? height - blank.yMm : blank.yMm})${blank.upright ? ' rotate(-90)' : ''}`}
        >
          {blank.lines.map(line => (
            <text key={line.offsetMm} y={line.offsetMm} fontSize={line.sizeMm}>
              {line.text}
            </text>
          ))}
        </g>
      )}
      {name && size >= 3 && (
        <text x={width / 2} y="-4" fontSize={size}>
          {name}
        </text>
      )}
    </g>
  );
}

/** The rack seen from the front, with cables that can be told apart by their number. */
export function RackDrawing({ rack, cables }: Pick<PublicPatch, 'rack' | 'cables'>) {
  return (
    <svg id="drawing" viewBox={viewBox(rack.box)} role="img" aria-label="The rack from the front, with its cables">
      <rect className="body" {...rack.body} rx="4" />
      {rack.rows.map((row, index) => (
        <rect key={index} className="row" {...row} />
      ))}
      {rack.panels.map((panel, index) => (
        <Panel key={index} panel={panel} />
      ))}
      <g className="cables">
        {cables.map(({ path, color, ends, clip }, index) => (
          <g key={index} data-cable={index} className={clip && 'clip'} style={{ color, ...rimStyle(color) }}>
            <path className="shadow" d={path} transform="translate(0.8 1.6)" />
            <path className="edge" d={path} />
            <path className="line" d={path} />
            {ends.map(({ x, y, radius }, end) => (
              <g key={end}>
                <circle className="plug" cx={x} cy={y} r={clip ? radius * 0.6 : radius} />
                {!clip && <circle className="tip" cx={x} cy={y} r={radius * 0.36} />}
              </g>
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}
