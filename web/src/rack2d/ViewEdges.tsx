import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Button } from '../design/controls';
import { edgeThings, followCovered } from '../views/covered';
import type { CameraRequest } from '../views/scene';
import type { Bounds } from './camera';
import type { CameraStore } from './cameraStore';
import { arrowOf, edgeChips, freeStart, stacksOf, type Edge, type EdgeChip, type Reachable } from './edgeChips';
import { union } from './rackLayout';

/** The key that asks for everything the chips name. */
const KEY = '.';
/** Between the chips and the window, and between them and what stands there already. */
const EDGE_PX = 8;

const allOf = (chips: readonly EdgeChip[]) => chips.map(chip => chip.bounds).reduce(union);

/** The chips at the edges of the view; pressing one, or the key, asks the view to take its thing in. */
export function ViewEdges({
  store,
  things,
  request,
  onTakeIn,
}: {
  store: CameraStore;
  things: readonly Reachable[];
  request: CameraRequest | undefined;
  onTakeIn(bounds: Bounds): void;
}) {
  const subscribe = useCallback((listener: () => void) => store.onSettle(listener), [store]);
  const camera = useSyncExternalStore(subscribe, () => store.settled);
  // Before its first size the canvas cannot be measured.
  const stage = things.length && store.stage.view.width ? store.limits : null,
    chips = stage ? edgeChips(things, camera, stage) : [];
  const requested = useRef(request?.serial);
  useEffect(() => {
    if (!request || request.serial === requested.current) return;
    requested.current = request.serial;
    if (request.to === 'reach' && chips.length) onTakeIn(allOf(chips));
  }, [request]);
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (place.current) return followCovered(() => placeStacks(place.current!), place.current);
  });
  if (!chips.length) return null;
  const only = chips.length === 1 ? [KEY] : undefined;
  return (
    <div ref={place} className="rack2d-edges">
      {stacksOf(chips).map(({ edge, named, more }) => (
        <div key={`${edge.x} ${edge.y}`} data-x={edge.x} data-y={edge.y}>
          {named.map(({ id, name, bounds }) => (
            <span key={id} className="k-bar">
              <Button keys={only} onClick={() => onTakeIn(bounds)}>
                {name} {arrowOf(edge)}
              </Button>
            </span>
          ))}
          {more.length > 0 && (
            <span className="k-bar">
              <Button title={more.map(({ name }) => name).join(', ')} onClick={() => onTakeIn(allOf(more))}>
                +{more.length}
              </Button>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Along the top and the bottom a stack stands in the row of the bars, where they leave room; at the sides it hugs the
 * window. So it lies on no jack one could aim at. Only a window too narrow for that has it further in.
 */
function placeStacks(within: HTMLElement) {
  const box = within.getBoundingClientRect(),
    bars = edgeThings().filter(bar => bar.width && bar.height);
  for (const stack of within.children as HTMLCollectionOf<HTMLElement>) {
    const edge = { x: Number(stack.dataset.x), y: Number(stack.dataset.y) } as Edge,
      { width, height } = stack.getBoundingClientRect(),
      wanted = ((edge.x + 1) / 2) * (box.width - width - 2 * EDGE_PX) + EDGE_PX;
    let left: number | null = wanted,
      top = (box.height - height) / 2;
    if (edge.y) {
      let inward = 0;
      do {
        top = edge.y < 0 ? EDGE_PX + inward : box.height - height - EDGE_PX - inward;
        const taken = [...bars, ...placed(within, stack)].flatMap(bar =>
          bar.top < box.top + top + height && bar.bottom > box.top + top
            ? [{ left: bar.left - box.left - EDGE_PX, right: bar.right - box.left + EDGE_PX }]
            : [],
        );
        left = freeStart(wanted, width, box.width, taken);
        inward += height;
      } while (left === null && inward < box.height / 2);
    }
    stack.style.left = `${left ?? wanted}px`;
    stack.style.top = `${top}px`;
  }
}

/** The stacks before this one, which have their places already. */
const placed = (within: HTMLElement, stack: Element) =>
  [...within.children].slice(0, [...within.children].indexOf(stack)).map(other => other.getBoundingClientRect());
