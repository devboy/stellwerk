import { useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { ObjectLabel } from '../design';
import type { CableSide } from '../model/cableInHand';
import type { OpenMenu } from '../views/openMenu';
import { coveredEdges } from '../views/covered';
import { Grip } from './Grip';
import type { Label, OverlayContent } from './labels';
import {
  createArrangement,
  noticeRoom,
  type Floating,
  type CableSpot,
  type ScreenBox,
  type ScreenPoint,
} from './placement';
import './overlays.css';

/** Where on the screen the things are that something floats beside, as a view tells it with every frame. */
export type OverlayPlaces = {
  /** The selected module. */
  module: ScreenBox | null;
  /** Where the menu of the selected cable opens. */
  cable: CableSpot | null;
  /** The request to the camera, by its number, that has led to this picture; null while the camera is on its way. */
  answers: number | undefined | null;
  /** What the pointer is on. */
  hovered: ScreenBox | null;
  plugs: Record<CableSide, ScreenBox | null>;
  /** The thing of the desk that is in the hand or chosen. */
  thing?: ScreenBox | null;
  thingId?: string | null;
  /** Where on the free desk the + stands. */
  plus?: ScreenPoint | null;
};
export type Overlays = { follow(places: OverlayPlaces, view: ScreenBox, obstacles?: readonly ScreenBox[]): void };

/** The part of the picture where a menu may open: clear of the bars, and of what is said for a while above the lower one. */
function menuRoom(picture: Element, view: ScreenBox): ScreenBox {
  const { left, top, right, bottom } = coveredEdges(picture, true);
  return {
    left: view.left + left,
    top: Math.max(view.top, top),
    right: view.right - right,
    bottom: view.bottom - Math.max(bottom, noticeRoom()),
  };
}

/** In this order they get their place, so a grip stays on what it takes and a name makes way. */
const SLOTS = ['plus', 'from', 'to', 'module', 'thing', 'menu', 'title', 'thingName', 'pointed'] as const;
type Slot = (typeof SLOTS)[number];

const pointBox = ({ left, top }: ScreenPoint): ScreenBox => ({ left, top, right: left, bottom: top });

type Props = {
  ref: Ref<Overlays>;
  content: OverlayContent;
  /** While patching, the name of the jack is what matters most. */
  large: boolean;
  menu: OpenMenu | null;
  /** The latest request to the camera. A menu that comes with one opens where that leads. */
  asked: number | undefined;
  /** The + of the desk. */
  plus?: ReactNode;
  onTake(instanceId: string): void;
  onTakeThing?(thing: string): void;
  onPull(cableId: string, side: CableSide): void;
  onCarry(pointerId: number, at: { x: number; y: number }, time: number): boolean;
};

/** Everything that floats at the pointer or at a plug over either view. Placed together, frame by frame, without rendering again. */
export function RackOverlays(props: Props) {
  const { ref, content, large, menu, asked, plus, onTake, onTakeThing, onPull, onCarry } = props;
  const [arrangement] = useState(createArrangement);
  const elements = useRef(new Map<Slot, HTMLElement>()),
    sizes = useRef(new Map<Slot, { width: number; height: number }>());
  const last = useRef<{ places: OverlayPlaces; view: ScreenBox; obstacles?: readonly ScreenBox[] } | null>(null);
  /** Where the name of what is pointed at last stood: it stays there until it goes. */
  const named = useRef<{ words: string; box: ScreenBox } | null>(null);
  const words = content.pointed ? `${content.pointed.title}|${content.pointed.detail}` : '';

  /** Where the menu opens. It has no place yet while the picture does not show what it is about, or is on its way. */
  const opening = ({ beside: { on, id } }: OpenMenu, places: OverlayPlaces, view: ScreenBox) => {
    const { answers, thing, thingId, cable: spot } = places;
    if (answers !== asked) return { box: null };
    if (on === 'thing') return { box: (thingId === id && thing) || null };
    return spot?.cable === id
      ? { box: spot.at, cable: { spot, room: menuRoom(elements.current.get('menu')!.offsetParent!, view) } }
      : { box: null };
  };

  const arrange = () => {
    if (!last.current) return;
    const { places, view, obstacles } = last.current;
    if (places.hovered) named.current = { words, box: places.hovered };
    const floating: Floating[] = SLOTS.flatMap((key): Floating[] => {
      const size = sizes.current.get(key);
      if (!elements.current.has(key) || !size) return [];
      switch (key) {
        case 'plus':
          return [{ key, size, as: 'spot', box: places.plus ? pointBox(places.plus) : null }];
        case 'thing':
          return [{ key, size, as: 'module-grip', box: places.thing ?? null }];
        case 'thingName':
          return [{ key, size, as: 'label', box: places.thing ?? null }];
        case 'from':
        case 'to':
          return [{ key, size, as: 'plug-grip', box: places.plugs[key] }];
        case 'module':
          return [{ key, size, as: 'module-grip', box: places.module }];
        case 'menu':
          return menu ? [{ key, size, as: 'menu', of: menu.of, ...opening(menu, places, view) }] : [];
        case 'title':
          return [{ key, size, as: 'label', box: places.module }];
        case 'pointed':
          return [
            {
              key,
              size,
              as: 'label',
              box: places.hovered ?? (named.current?.words === words ? named.current.box : null),
            },
          ];
      }
    });
    for (const [key, at] of arrangement(floating, view, obstacles)) {
      const { style } = elements.current.get(key as Slot)!;
      style.visibility = at ? 'visible' : 'hidden';
      if (at) style.transform = `translate(${Math.round(at.left)}px, ${Math.round(at.top)}px)`;
    }
  };
  const latest = useRef(arrange);
  latest.current = arrange;
  useImperativeHandle(
    ref,
    () => ({
      follow(places, view, obstacles) {
        last.current = { places, view, obstacles };
        latest.current();
      },
    }),
    [],
  );

  const measure = (key: Slot, element: HTMLElement) =>
    sizes.current.set(key, { width: element.offsetWidth, height: element.offsetHeight });
  // What was rendered just now is placed before it is seen.
  useLayoutEffect(() => {
    for (const [key, element] of elements.current) measure(key, element);
    arrange();
  });
  // Typing in the menu, another interface size or the font arriving change sizes without a render here.
  const [observer] = useState(
    () =>
      new ResizeObserver(entries => {
        for (const { target } of entries) measure((target as HTMLElement).dataset.slot as Slot, target as HTMLElement);
        latest.current();
      }),
  );
  const [slots] = useState(
    () =>
      Object.fromEntries(
        SLOTS.map(key => [
          key,
          (element: HTMLDivElement | null) => {
            if (!element) return;
            elements.current.set(key, element);
            observer.observe(element);
            return () => {
              observer.unobserve(element);
              elements.current.delete(key);
              sizes.current.delete(key);
            };
          },
        ]),
      ) as Record<Slot, (element: HTMLDivElement | null) => void>,
  );

  const label = (key: Slot, { title, detail, warning }: Label) => (
    <div
      ref={slots[key]}
      data-slot={key}
      className="floating floating--label"
      data-large={(key === 'pointed' && large) || undefined}
    >
      <ObjectLabel title={title} detail={detail} tone={warning ? 'warn' : 'plain'} />
    </div>
  );
  const grip = (key: Slot, name: string, take: () => void) => (
    <div ref={slots[key]} data-slot={key} key={key} className="floating grip" data-keeps-hover>
      <Grip label={name} onTake={take} onCarry={onCarry} />
    </div>
  );
  const { title, takes, pulls, pointed, thing } = content;
  return (
    <>
      {plus && (
        <div ref={slots.plus} data-slot="plus" className="floating">
          {plus}
        </div>
      )}
      {thing.takes && onTakeThing && grip('thing', 'Move', () => onTakeThing(thing.takes!))}
      {thing.label && label('thingName', thing.label)}
      {title && label('title', title)}
      {takes && grip('module', 'Pick up', () => onTake(takes))}
      {pulls && (['from', 'to'] as const).map(side => grip(side, 'Pull this plug out', () => onPull(pulls, side)))}
      {pointed && label('pointed', pointed)}
      {menu && (
        <div ref={slots.menu} data-slot="menu" className="floating floating--menu">
          {menu.content}
        </div>
      )}
    </>
  );
}
