import type { Outline } from '../hardware/controlOutline';

function ringPath(outer: number, inner: number) {
  const circle = (radius: number) =>
    `M 0 ${-radius} a ${radius} ${radius} 0 1 0 0 ${radius * 2} a ${radius} ${radius} 0 1 0 0 ${-radius * 2} Z`;
  return `${circle(outer)} ${circle(inner)}`;
}

/** The outline of a jack or control around the origin. It is both the highlight and the area that can be clicked. */
export function OutlineShape({ outline }: { outline: Outline }) {
  if (outline.shape === 'rect') {
    const { halfWidthMm: x, halfHeightMm: y, cornerMm, angleDeg } = outline;
    return (
      <rect
        x={-x}
        y={-y}
        width={x * 2}
        height={y * 2}
        rx={Math.min(cornerMm, x, y)}
        className="rack2d-outline"
        transform={angleDeg ? `rotate(${angleDeg})` : undefined}
      />
    );
  }
  return outline.innerRadiusMm > 0 ? (
    <path d={ringPath(outline.radiusMm, outline.innerRadiusMm)} fillRule="evenodd" className="rack2d-outline" />
  ) : (
    <circle r={outline.radiusMm} className="rack2d-outline" />
  );
}
