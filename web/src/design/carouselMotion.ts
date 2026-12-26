import { springStep, SPRINGS, type Moving } from './motion.ts';
import { APPEAR_SECONDS, LEAVE_SECONDS, NOTHING_LEFT, type Row } from './carouselRow.ts';

export const towards = (value: number, goal: number, by: number) =>
  value < goal ? Math.min(goal, value + by) : Math.max(goal, value - by);

/** Moves something on its spring, or without animations right there. */
function settle(moving: Moving, goal: number, seconds: number, animated: boolean): void {
  if (animated) springStep(moving, goal, SPRINGS.browse, seconds, 100);
  else Object.assign(moving, { value: goal, speed: 0 });
}

/**
 * Moves the panels of a row on by some seconds: the position towards the one aimed at, each panel towards its place, and
 * those that come and go further in or out. `held` is a row moved by hand. Returns whether anything moved.
 */
export function stepRow(row: Row, position: Moving, held: boolean, seconds: number, animated: boolean): boolean {
  let moved = false;
  const target = held ? undefined : row.nodes.find(({ key }) => key === row.aimed);
  if (target && (position.value !== target.slot || position.speed)) {
    settle(position, target.slot, seconds, animated);
    moved = true;
  }
  for (const node of row.nodes) {
    if (node.offset.value || node.offset.speed) {
      settle(node.offset, 0, seconds, animated);
      moved = true;
    }
    if (node.presence < 1) {
      node.presence = towards(node.presence, 1, animated ? seconds / APPEAR_SECONDS : 1);
      moved = true;
    }
  }
  if (row.ghosts.length) {
    for (const ghost of row.ghosts) ghost.presence = towards(ghost.presence, 0, animated ? seconds / LEAVE_SECONDS : 1);
    row.ghosts = row.ghosts.filter(({ presence }) => presence > NOTHING_LEFT);
    moved = true;
  }
  return moved;
}
