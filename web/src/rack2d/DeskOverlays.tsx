import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Grip } from '../overlays/Grip';
import type { DeskScene } from '../views/desk';
import type { Point } from './camera';
import type { CameraStore } from './cameraStore';

/** What floats beside something of the board: its place there in millimetres, and how it hangs from it. */
export type Floating = {
  key: string;
  at: Point;
  hang: 'above' | 'middle' | 'beside';
  content: ReactNode;
  /** Where one that hangs beside goes over to where the picture ends before it does. */
  otherSide?: Point;
};

type Props = {
  store: CameraStore;
  items: readonly Floating[];
};

/** Keeps what belongs to places on the board there, frame by frame, without rendering again. */
export function DeskOverlays({ store, items }: Props) {
  const places = useRef(new Map<string, HTMLElement>());
  useLayoutEffect(() => {
    const follow = () => {
      const { x, y, scale } = store.camera;
      for (const { key, at, otherSide } of items) {
        const element = places.current.get(key);
        if (!element) continue;
        const over =
          otherSide &&
          at.x * scale + x + (element.firstElementChild as HTMLElement).offsetWidth >
            (element.parentElement?.clientWidth ?? Infinity);
        const where = over ? otherSide : at;
        element.toggleAttribute('data-over', !!over);
        element.style.transform = `translate(${where.x * scale + x}px, ${where.y * scale + y}px)`;
      }
    };
    follow();
    return store.onFrame(follow);
  }, [store, items]);
  return items.map(({ key, hang, content }) => (
    <div
      key={key}
      className="rack2d-floating"
      data-hang={hang}
      ref={element => void (element ? places.current.set(key, element) : places.current.delete(key))}
      onPointerDown={event => event.stopPropagation()}
    >
      <div>{content}</div>
    </div>
  ));
}

/** The grip of the chosen thing, which takes it in hand. */
export function ThingGrip({ desk, thing }: { desk: DeskScene; thing: string }) {
  const name = desk.things.find(({ id }) => id === thing)?.name ?? '';
  return <Grip label={`Move ${name}`} onTake={() => desk.onTakeThing(thing, null)} onCarry={() => true} />;
}
