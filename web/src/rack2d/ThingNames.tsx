import type { Bounds } from './camera';

/** About the width of a letter of a name, in the pixels it is written with. */
const LETTER_PX = 7.5;

/** Cut to the width of its thing, so that the names of neighbours never run into each other; none where nothing fits. */
export function cutName(name: string, room: number): string {
  const letters = Math.floor(room);
  if (name.length <= letters) return name;
  return letters < 3 ? '' : `${name.slice(0, letters - 1).trimEnd()}…`;
}

/** What each thing is called, above it, at a size that stays readable. `px` is one screen pixel on the board. */
export function ThingNames({
  names,
  px,
}: {
  names: readonly { name: string; bounds: Bounds; ruled: boolean }[];
  px: number;
}) {
  return (
    <g className="rack2d-thing-names" aria-hidden="true">
      {names.map(({ name, bounds, ruled }, index) => (
        <text key={index} x={bounds.x} y={bounds.y - 6} data-ruled={ruled || undefined}>
          {cutName(name, bounds.width / (LETTER_PX * px))}
        </text>
      ))}
    </g>
  );
}
