import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { scaled, Swatch } from '../../design';
import type { ScreenPoint } from '../../overlays/placement';
import type { NamesInPlace } from './FocusSheet';
import type { JackLine } from './jackLines';

const ABOVE_PX = 8,
  EDGE_PX = 16;

const edges = (corners: readonly ScreenPoint[]) => ({
  left: Math.min(...corners.map(({ left }) => left)),
  top: Math.min(...corners.map(({ top }) => top)),
});

/** The names of the modules that stand beside the one in focus, each right above its panel, because cables hang down across everything below it. */
export function NeighbourNames({
  lines,
  onPoint,
  onGo,
  ref,
}: {
  lines: readonly JackLine[];
  onPoint(line: JackLine | null): void;
  onGo(line: JackLine): void;
  ref: Ref<NamesInPlace>;
}) {
  const elements = useRef(new Map<string, HTMLElement>());
  const neighbours = useMemo(() => {
    const found = new Map<string, JackLine[]>();
    for (const line of lines)
      found.set(line.at.other.instanceId, [...(found.get(line.at.other.instanceId) ?? []), line]);
    return [...found];
  }, [lines]);
  useImperativeHandle(
    ref,
    () => ({
      follow({ corners: focused, neighbours: standing }, width) {
        const middle = edges(focused);
        for (const [id, element] of elements.current) {
          const corners = standing?.get(id);
          element.style.visibility = corners ? 'inherit' : 'hidden';
          if (!corners) continue;
          // A long name moves outwards from its panel instead of over the module in focus.
          const { left, top } = edges(corners),
            end = left < middle.left ? middle.left : width,
            kept = Math.max(scaled(EDGE_PX), Math.min(end - element.offsetWidth - scaled(EDGE_PX), left));
          element.style.transform = `translate(${Math.round(kept)}px, ${Math.round(Math.max(scaled(EDGE_PX), top - element.offsetHeight - scaled(ABOVE_PX)))}px)`;
        }
      },
    }),
    [neighbours],
  );
  return neighbours.map(([id, own]) => (
    <section
      key={id}
      className="focus-neighbour k-shade"
      ref={element => {
        if (element) elements.current.set(id, element);
        else elements.current.delete(id);
      }}
    >
      <h3>{own[0]!.far.module}</h3>
      {own.map(line => (
        <button
          key={line.key}
          type="button"
          title={`Go to ${line.far.module}`}
          onPointerEnter={() => onPoint(line)}
          onPointerLeave={() => onPoint(null)}
          onFocus={() => onPoint(line)}
          onBlur={() => onPoint(null)}
          onClick={() => onGo(line)}
        >
          <Swatch color={line.at.cable.color ?? ''} name="" />
          <span>{line.at.side === 'from' ? `${line.name} → ${line.far.jack}` : `${line.far.jack} → ${line.name}`}</span>
        </button>
      ))}
    </section>
  ));
}
