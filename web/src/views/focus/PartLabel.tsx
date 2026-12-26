import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import { ObjectLabel, scaled } from '../../design';
import type { ScreenPoint } from '../../overlays/placement';
import type { ModuleInPicture } from './followModule';

/** A label that keeps its place above one control, frame by frame. */
export type LabelInPlace = { follow(module: ModuleInPicture): void };

const ABOVE_PX = 26;

export function PartLabel({
  controlId,
  title,
  detail,
  ref,
}: {
  controlId: string;
  title: string;
  detail: string;
  ref: Ref<LabelInPlace>;
}) {
  const element = useRef<HTMLDivElement>(null),
    places = useRef<ReadonlyMap<string, ScreenPoint>>(null);
  const place = () => {
    const at = places.current?.get(controlId),
      { style, offsetWidth, offsetHeight } = element.current!;
    style.visibility = at ? 'inherit' : 'hidden';
    if (at)
      style.transform = `translate(${Math.round(at.left - offsetWidth / 2)}px, ${Math.round(at.top - offsetHeight - scaled(ABOVE_PX))}px)`;
  };
  useImperativeHandle(ref, () => ({
    follow({ controls }) {
      places.current = controls;
      place();
    },
  }));
  useLayoutEffect(place);
  return (
    <div ref={element} className="focus-part" data-testid="focus-part">
      <ObjectLabel title={title} detail={detail} />
    </div>
  );
}
