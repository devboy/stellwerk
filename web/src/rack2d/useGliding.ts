import { pictureFrames } from '../frames/pictureFrames';
import { useLayoutEffect, useRef, useState } from 'react';
import { TIMES, weighted } from '../design';
import type { Bounds } from './camera';

type Places = ReadonlyMap<string, Bounds>;
const same = (a: Bounds | undefined, b: Bounds) =>
  !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

const onTheWay = (from: Bounds, to: Bounds, way: number): Bounds => ({
  x: from.x + (to.x - from.x) * way,
  y: from.y + (to.y - from.y) * way,
  width: from.width + (to.width - from.width) * way,
  height: from.height + (to.height - from.height) * way,
});

/** Shows panels on their way when their places change, starting from where they are seen now. `follows` are at the pointer and never lag. */
export function useGliding(places: Places, follows: ReadonlySet<string>, animated: boolean): Places {
  const shown = useRef(places),
    [, draw] = useState(0);
  if (!animated) shown.current = places;
  const target = useRef(places);
  if (target.current !== places) {
    target.current = places;
    // What follows the pointer is there at once, in this very render.
    const next = new Map<string, Bounds>();
    let onTheirWay = false;
    for (const [id, bounds] of places) {
      const before = shown.current.get(id),
        there = !animated || follows.has(id) || !before || same(before, bounds);
      next.set(id, there ? bounds : before);
      onTheirWay ||= !there;
    }
    // Whoever compares the two can tell that everything has arrived.
    shown.current = onTheirWay ? next : places;
  }
  useLayoutEffect(() => {
    const from = shown.current,
      moving = [...places].filter(([id, bounds]) => !same(from.get(id), bounds));
    if (!moving.length) return;
    let start: number | null = null,
      frame = pictureFrames.request(function glide(now) {
        start ??= now;
        const part = Math.min(1, (now - start) / TIMES.settle),
          way = weighted(part),
          next = new Map(shown.current);
        for (const [id, to] of moving) {
          next.set(id, part === 1 ? to : onTheWay(from.get(id)!, to, way));
        }
        shown.current = part === 1 ? places : next;
        draw(count => count + 1);
        if (part < 1) frame = pictureFrames.request(glide);
      });
    return () => pictureFrames.cancel(frame);
  }, [places]);
  return shown.current;
}
