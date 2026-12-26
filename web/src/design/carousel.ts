import type { Moving } from './motion.ts';
import { stepRow, towards } from './carouselMotion.ts';
import { emptyRow, layRow, nearest, shownAt, type Row } from './carouselRow.ts';
import { seenItems } from './carouselView.ts';

/**
 * Where the panels of a row of results are while someone browses it. One position runs along the row and follows the one
 * aimed at; everything else follows from where a panel is relative to it. It knows nothing about how a panel is drawn.
 *
 * Panels always stand in the order of the list. Only those near the position exist, and what lies far between it and the
 * aim is left out of the row, so that a long way is as short as a near one.
 */
export type Carousel = {
  /** What is listed now, in order, and which of it to bring to the middle. */
  list(entries: readonly CarouselEntry[], aim: string | null): void;
  /** Brings another of the listed ones to the middle. */
  aim(key: string): void;
  /** Moves the row by hand, by this far to the left. It stays where it is put until `release`. */
  drag(mm: number): void;
  /** Lets go of the row while it moves at this speed, and returns what it comes to rest on. */
  release(speed: number): string | null;
  /** Fades the row out where it is. `list` opens it again. */
  close(): void;
  /** Moves on by some seconds. Returns whether anything looks different than before. */
  step(seconds: number, animated: boolean): boolean;
  /** Everything there is to show, in no particular order. */
  items(): readonly CarouselItem[];
  /** Whether there is, or is about to be, anything to show. */
  active(): boolean;
  /** What the position is on its way to. */
  chosen(): string | null;
};

export type CarouselEntry = { key: string; /** In millimetres. */ width: number };
export type CarouselItem = {
  key: string;
  width: number;
  /** From the middle of the row to the middle of this panel, in millimetres. */
  at: number;
  /** The same counted in panels: 0 in the middle, -1 for the one to its left, and everything between while moving. */
  slots: number;
  /** How much of it is there, from 0 to 1. */
  presence: number;
  /** On its way out, no longer part of the list's order. */
  leaving: boolean;
};

export { GAP_MM, REACH } from './carouselRow.ts';

const OPEN_SECONDS = 0.22,
  CLOSE_SECONDS = 0.14;
/** The room gets darker first, for a row that comes out of the dark has to have one. */
const DUSK_SECONDS = 0.08,
  BEFORE = -DUSK_SECONDS / OPEN_SECONDS;
/** A panel thrown by hand goes on as far as it would in this time. */
const COASTS_SECONDS = 0.15;

export function createCarousel(): Carousel {
  let row: Row = emptyRow();
  let held = false,
    open = false,
    changed = false;
  const position: Moving = { value: 0, speed: 0 };
  /** How far the row has come out of the dark, and how much of it the curtain still lets through. */
  let opened = BEFORE,
    curtain = 1;

  const lay = (next: readonly CarouselEntry[], aim: string | null, listed: boolean) => {
    row = layRow(row, next, aim, listed, position.value);
  };
  const clear = () => {
    row = emptyRow();
    held = false;
    position.value = position.speed = 0;
    opened = BEFORE;
    curtain = 1;
  };

  const carousel: Carousel = {
    list(next, aim) {
      open = changed = true;
      const same =
        next.length === row.entries.length &&
        next.every(
          (entry, index) => entry.key === row.entries[index]!.key && entry.width === row.entries[index]!.width,
        );
      if (same) {
        if (aim !== null) carousel.aim(aim);
        return;
      }
      held = false;
      const empty = row.nodes.length === 0;
      lay(next, aim, true);
      if (empty) {
        const node = row.nodes.find(({ key }) => key === row.aimed);
        if (node) {
          position.value = node.slot;
          position.speed = 0;
        }
      }
    },
    aim(key) {
      if (key === row.aimed || !row.indices.has(key)) return;
      held = false;
      changed = true;
      lay(row.entries, key, false);
    },
    drag(mm) {
      const { nodes } = row;
      if (!nodes.length) return;
      held = changed = true;
      position.value = Math.max(shownAt(nodes[0]!), Math.min(shownAt(nodes.at(-1)!), position.value + mm));
      position.speed = 0;
      // The row goes on as far as it is pulled.
      const under = nearest(nodes, position.value)!.key;
      if (under !== row.aimed) lay(row.entries, under, false);
    },
    release(speed) {
      if (!row.nodes.length) return null;
      held = false;
      changed = true;
      const goal = position.value + speed * COASTS_SECONDS;
      const node = row.nodes.reduce((best, item) =>
        Math.abs(item.slot - goal) < Math.abs(best.slot - goal) ? item : best,
      );
      position.speed = speed;
      lay(row.entries, node.key, false);
      return row.aimed;
    },
    close() {
      if (!open) return;
      open = held = false;
      changed = true;
    },
    step(seconds, animated) {
      let moved = changed;
      changed = false;
      if (!open && !row.nodes.length && !row.ghosts.length) return moved;
      const opening = towards(opened, open ? 1 : opened, animated ? seconds / OPEN_SECONDS : 1 - BEFORE);
      const curtaining = towards(curtain, open ? 1 : 0, animated ? seconds / CLOSE_SECONDS : 1);
      if (opening !== opened || curtaining !== curtain) moved = true;
      opened = opening;
      curtain = curtaining;
      if (!open && curtain === 0) {
        clear();
        return true;
      }
      return stepRow(row, position, held, seconds, animated) || moved;
    },
    items: () => seenItems(row, position.value, opened, curtain),
    active: () => open || row.nodes.length > 0 || row.ghosts.length > 0,
    chosen: () => row.aimed,
  };
  return carousel;
}
