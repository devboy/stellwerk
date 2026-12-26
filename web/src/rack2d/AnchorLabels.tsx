import { useMemo } from 'react';
import type { Definition, Instance } from '../generated/contracts';
import { panelPoint } from '../hardware/panelPoint';
import { halfExtents, type AnchorOutlines } from '../hardware/controlOutline';
import { layoutAnchorLabels } from './labelLayout';
import { moduleSize } from './rackLayout';

/** Names beside the jacks and controls of a panel that has no photo with printed ones. */
export function AnchorLabels({
  instance,
  definition,
  outlines,
  fontMm,
}: {
  instance: Instance;
  definition: Definition;
  outlines: AnchorOutlines;
  fontMm: number;
}) {
  const labels = useMemo(() => {
    const { width, height } = moduleSize(definition);
    const anchors = [
      [definition.ports, outlines.ports],
      [definition.controls, outlines.controls],
    ] as const;
    const named = anchors.flatMap(([items, outlineOf]) =>
      items.flatMap(item => {
        const outline = outlineOf.get(item.id);
        if (!outline) return [];
        const [halfWidthMm, halfHeightMm] = halfExtents(outline.body);
        return [{ label: item.label, ...panelPoint(instance, definition, item), halfWidthMm, halfHeightMm }];
      }),
    );
    return layoutAnchorLabels(named, width, height, fontMm).flatMap((place, index) =>
      place ? [{ key: index, label: named[index].label, ...place }] : [],
    );
  }, [instance, definition, outlines, fontMm]);
  return (
    <>
      {labels.map(({ key, label, x, y, textAnchor }) => (
        <text
          key={key}
          x={x}
          y={y}
          textAnchor={textAnchor}
          fontSize={fontMm}
          strokeWidth={fontMm * 0.2}
          className="rack2d-anchor-label"
        >
          {label}
        </text>
      ))}
    </>
  );
}
