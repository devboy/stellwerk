import type { Bounds } from './camera';

/** What each thing is called, above it, at a size that stays readable. */
export function ThingNames({ names }: { names: readonly { name: string; bounds: Bounds; ruled: boolean }[] }) {
  return (
    <g className="rack2d-thing-names" aria-hidden="true">
      {names.map(({ name, bounds, ruled }, index) => (
        <text key={index} x={bounds.x} y={bounds.y - 6} data-ruled={ruled || undefined}>
          {name}
        </text>
      ))}
    </g>
  );
}
