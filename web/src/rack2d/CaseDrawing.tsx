import { memo } from 'react';
import { HP_MM } from '../generated/contracts.ts';
import type { Bounds } from './camera';
import type { RackLayout, RowLayout } from './rackLayout';

const RAIL_MM = 9;

function Rails({ bounds }: { bounds: Bounds }) {
  return (
    <>
      {[bounds.y, bounds.y + bounds.height - RAIL_MM].map(y => (
        <g key={y} transform={`translate(${bounds.x} ${y})`}>
          <rect width={bounds.width} height={RAIL_MM} className="rack2d-rail-bar" />
          <rect width={bounds.width} height={RAIL_MM} fill="url(#rack2d-rail-holes)" />
        </g>
      ))}
    </>
  );
}

function Row({ row: { row, bounds, usedHp } }: { row: RowLayout }) {
  return (
    <g data-testid={`rack-row-${row.id}`} data-row-id={row.id} data-empty={usedHp === 0 || undefined}>
      <rect {...bounds} className="rack2d-well" />
      <Rails bounds={bounds} />
    </g>
  );
}

/** The case as one body with a well and two rails per row. */
export const CaseDrawing = memo(function CaseDrawing({ layout }: { layout: RackLayout }) {
  return (
    <g className="rack2d-case">
      <defs>
        <pattern id="rack2d-rail-holes" width={HP_MM} height={RAIL_MM} patternUnits="userSpaceOnUse">
          <circle cx={HP_MM / 2} cy={RAIL_MM / 2} r="1.3" className="rack2d-rail-hole" />
        </pattern>
      </defs>
      <rect {...layout.caseBounds} rx="5" className="rack2d-case-body" />
      {layout.rows.map(row => (
        <Row key={row.row.id} row={row} />
      ))}
    </g>
  );
});

export const DeskDrawing = memo(function DeskDrawing({
  bounds,
  state,
}: {
  bounds: Bounds;
  state: 'idle' | 'valid' | 'blocked';
}) {
  return (
    <g className="rack2d-bench-zone" data-state={state} data-testid="rack-bench-drop-zone">
      <rect {...bounds} rx="5" />
    </g>
  );
});
