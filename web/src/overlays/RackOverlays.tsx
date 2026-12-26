import { useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { ObjectLabel } from '../design';
import type { CableSide } from '../model/cableInHand';
import { Grip } from './Grip';
import type { Label, OverlayContent } from './labels';
import { createArrangement, type Floating, type JacksToKeepClear, type ScreenBox, type ScreenPoint } from './placement';
import './overlays.css';

/** Where on the screen the things are that something floats beside, as a view tells it with every frame. */
export type OverlayPlaces = {
  /** The selected module. */
  module: ScreenBox | null;
  /** The place on the selected cable where its menu belongs. */
  cable: ScreenBox | null;
  /** What the pointer is on. */
  hovered: ScreenBox | null;
  plugs: Record<CableSide, ScreenBox | null>;
  jacks?: JacksToKeepClear;
  /** The thing of the desk that is in the hand or chosen. */
  thing?: ScreenBox | null;
  /** Where on the free desk the + stands. */
  plus?: ScreenPoint | null;
};
export type Overlays = { follow(places: OverlayPlaces, view: ScreenBox, obstacles?: readonly ScreenBox[]): void };

/** In this order they get their place, so a grip stays on what it takes and a name makes way. */
const SLOTS = ['plus', 'from', 'to', 'module', 'thing', 'menu', 'deskMenu', 'title', 'thingName', 'pointed'] as const;
type Slot = (typeof SLOTS)[number];

/** The line that says what just happened lies over the picture too, and the menu's buttons must not end up under it. */
function noticeBox(menu: HTMLElement): ScreenBox[] {
  const line = document.querySelector('.notice-place > *'),
    picture = menu.offsetParent?.getBoundingClientRect();
  if (!line || !picture) return [];
  const { left, top, right, bottom } = line.getBoundingClientRect();
  return [
    { left: left - picture.left, top: top - picture.top, right: right - picture.left, bottom: bottom - picture.top },
  ];
}

const pointBox = ({ left, top }: ScreenPoint): ScreenBox => ({ left, top, right: left, bottom: top });

type Props = {
  ref: Ref<Overlays>;
  content: OverlayContent;
  /** While patching, the name of the jack is what matters most. */
  large: boolean;
  /** The menu of the selected cable. */
  menu: ReactNode;
  /** The + of the desk and what belongs beside the chosen thing or desk cable. */
  plus?: ReactNode;
  deskMenu?: ReactNode;
  onTake(instanceId: string): void;
  onTakeThing?(thing: string): void;
  onPull(cableId: string, side: CableSide): void;
  onCarry(pointerId: number, at: { x: number; y: number }, time: number): boolean;
};

/** Everything that floats at the pointer or at a plug over either view. Placed together, frame by frame, without rendering again. */
export function RackOverlays(props: Props) {
  const { ref, content, large, menu, plus, deskMenu, onTake, onTakeThing, onPull, onCarry } = props;
  const [arrangement] = useState(createArrangement);
  const elements = useRef(new Map<Slot, HTMLElement>()),
    sizes = useRef(new Map<Slot, { width: number; height: number }>());
  const last = useRef<{ places: OverlayPlaces; view: ScreenBox; obstacles?: readonly ScreenBox[] } | null>(null);
  /** Where the name of what is pointed at last stood: it stays there until it goes. */
  const named = useRef<{ words: string; box: ScreenBox } | null>(null);
  const words = content.pointed ? `${content.pointed.title}|${content.pointed.detail}` : '';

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
        case 'deskMenu':
          // A thing is what its menu is about, so that stands beside it; a cable only wants its jacks free.
          return [
            places.thing
              ? { key, size, as: 'label', box: places.thing }
              : { key, size, as: 'menu', box: places.cable, jacks: places.jacks },
          ];
        case 'from':
        case 'to':
          return [{ key, size, as: 'plug-grip', box: places.plugs[key] }];
        case 'module':
          return [{ key, size, as: 'module-grip', box: places.module }];
        case 'menu':
          return [{ key, size, as: 'menu', box: places.cable, jacks: places.jacks }];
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
    const menuElement = elements.current.get('menu') ?? elements.current.get('deskMenu'),
      covering = menuElement ? [...(obstacles ?? []), ...noticeBox(menuElement)] : obstacles;
    for (const [key, at] of arrangement(floating, view, covering)) {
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
      {deskMenu && (
        <div ref={slots.deskMenu} data-slot="deskMenu" className="floating floating--menu">
          {deskMenu}
        </div>
      )}
      {title && label('title', title)}
      {takes && grip('module', 'Pick up', () => onTake(takes))}
      {pulls && (['from', 'to'] as const).map(side => grip(side, 'Pull this plug out', () => onPull(pulls, side)))}
      {pointed && label('pointed', pointed)}
      {menu && (
        <div ref={slots.menu} data-slot="menu" className="floating floating--menu">
          {menu}
        </div>
      )}
    </>
  );
}
