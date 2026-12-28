import { KIND_DRAWINGS } from './kindDrawings';
import { following } from './scale';

/** One family: 20 px, a 1.5 px line, round ends, open shapes where the thing itself is open. */
const PATHS = {
  search: 'M8.75 14.5a5.75 5.75 0 1 0 0-11.5 5.75 5.75 0 0 0 0 11.5ZM13 13l4 4',
  close: 'm5 5 10 10M15 5 5 15',
  back: 'M11.5 4.5 6 10l5.5 5.5M6.5 10H16',
  chevron: 'm8 5 5 5-5 5',
  down: 'm5.5 8 4.5 4.5L14.5 8',
  menu: 'M3.5 6h13M3.5 10h13M3.5 14h13',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  check: 'm4 10.5 4 4 8-9',
  more: 'M4.5 10h.01M10 10h.01M15.5 10h.01',
  cable: 'M4 3v4M2.5 7h3v3h-3zM4 10v2.5a4 4 0 0 0 8 0v-5a2 2 0 0 1 4 0V10M14.5 10h3v3h-3zM16 13v4',
  jack: 'M10 16.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM10 12.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z',
  knob: 'M10 16.5a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM10 10.5 13 7',
  module: 'M6 3h8v14H6zM10 6.5h.01M10 13.5h.01',
  lift: 'M5 9V3h10v6zM3 13h3l1.5 2h5l1.5-2h3M10 17v.01',
  turn: 'M4 10a6 6 0 0 1 10.3-4.2L16.5 8M16.5 4v4h-4M16 10a6 6 0 0 1-10.3 4.2L3.5 12M3.5 16v-4h4',
  frame: 'M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4',
  flat: 'M3 5h14v10H3zM3 10h14',
  room: 'm3 7 7-4 7 4v7l-7 4-7-4zM3 7l7 4 7-4M10 11v7',
  flow: 'M3 5h4M13 10h4M3 15h4M7 5c3.5 0 2.5 5 6 5M7 15c3.5 0 2.5-5 6-5',
  versions: 'M3 6h8v11H3zM6 3.5h8V14M9 1.5h8V11',
  guide: 'M4 4.5h.01M4 10h.01M4 15.5h.01M8 4.5h9M8 10h9M8 15.5h6',
  camera: 'M3 6h3.5L8 4h4l1.5 2H17v10H3zM10 13.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5Z',
  film: 'M3 5h10v10H3zM13 9l4-2.5v7L13 11',
  share: 'M10 12.5V3M6.5 6 10 2.5 13.5 6M4 10v7h12v-7',
  undo: 'M7 4 3.5 7.5 7 11M4 7.5h7.5a4.5 4.5 0 0 1 0 9H8',
  redo: 'm13 4 3.5 3.5L13 11M16 7.5H8.5a4.5 4.5 0 0 0 0 9H12',
  remove: 'M4 6h12M8 6V3.5h4V6M5.5 6l.8 10.5h7.4L14.5 6',
  edit: 'm4 16 .8-3.5L13.5 3.8l2.7 2.7L7.5 15.2zM12 5.3 14.7 8',
  lock: 'M5 9h10v7.5H5zM7 9V6.5a3 3 0 0 1 6 0V9',
  unlock: 'M5 9h10v7.5H5zM7 9V6.5a3 3 0 0 1 5.8-1',
  ...KIND_DRAWINGS,
  play: 'M6.5 4.5l9 5.5-9 5.5z',
  pause: 'M7 4.5v11M13 4.5v11',
  sound: 'M3 8v4h3l4 3.5v-11L6 8zM13 7.5a3.5 3.5 0 0 1 0 5M15.3 5a7 7 0 0 1 0 10',
  settings: 'M3 6h8M15 6h2M13 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM3 14h2M9 14h8M7 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  keyboard: 'M2.5 5.5h15v9h-15zM5.5 8.5h.01M8.5 8.5h.01M11.5 8.5h.01M14.5 8.5h.01M7 11.8h6',
  grip: 'M7.5 5h.01M12.5 5h.01M7.5 10h.01M12.5 10h.01M7.5 15h.01M12.5 15h.01',
  // Signs on keys, which the typeface doesn't have.
  command:
    'M7.5 7.5h5v5h-5zM7.5 7.5v-2a2 2 0 1 0-2 2zM12.5 7.5h2a2 2 0 1 0-2-2zM12.5 12.5v2a2 2 0 1 0 2-2zM7.5 12.5h-2a2 2 0 1 0 2 2z',
  shift: 'm10 3.5 6.5 7H13v5.5H7v-5.5H3.5z',
  option: 'M3 5h4.5l5 10H17M12.5 5H17',
  erase: 'M7.5 5H17v10H7.5L3 10zM10 8l4 4M14 8l-4 4',
  enter: 'M16 5v5.5H4.5M8 7l-3.5 3.5L8 14',
} as const;

export type IconName = keyof typeof PATHS;

const DOTS: ReadonlySet<IconName> = new Set(['more', 'grip', 'keyboard']);

export function Icon({
  name,
  size = 20,
  kind,
}: {
  name: IconName;
  size?: number;
  /** Marks it as the drawing of a kind of thing. */ kind?: string;
}) {
  return (
    <svg
      className="k-icon"
      data-kind={kind}
      viewBox="0 0 20 20"
      style={{ width: following(size), height: following(size) }}
      fill="none"
      stroke="currentColor"
      strokeWidth={DOTS.has(name) ? 1.9 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
