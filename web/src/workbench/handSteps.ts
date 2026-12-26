import type { Project } from '../generated/contracts';
import type { Notice, Workbench } from './api';
import { nextFitting, nudged } from './handMoves';
import type { HandControl } from './useHand';

/** Moving what is in hand without the pointer, keeping the place it goes to in sight. */
export function handMoves(
  hand: HandControl,
  project: Project | undefined,
  camera: Workbench['camera'],
  notify: (notice: Notice) => void,
) {
  /** Aims at a place that may be anywhere in the rack. */
  const aimAt = (rowId: string, xHp: number, hp = 1) => {
    hand.aim({ on: 'row', rowId, xHp });
    camera({ to: 'stretch', rowId, xHp, hp });
  };
  return {
    aimAt,
    nudge(hp: number, rows: number) {
      if (hand.hand.kind !== 'modules' || !project) return;
      const to = nudged(project, hand.hand.modules, hand.currentAim(), hand.places, hp, rows);
      aimAt(to.rowId, to.xHp, to.hp);
    },
    nextFit(step: 1 | -1) {
      const next = nextFitting(hand.places, hand.currentAim(), step);
      if (next) aimAt(next.rowId, next.xHp);
      else notify({ text: 'There is no free place without moving others' });
    },
  };
}
