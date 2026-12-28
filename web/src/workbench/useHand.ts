import { useMemo, useRef, useState } from 'react';
import type { Project } from '../generated/contracts';
import { heldCable, recolorHand } from '../model/cableInHand';
import {
  fittingPlaces,
  handStillExists,
  planDrop,
  projectWithHand,
  sameAim,
  stretchesOf,
  type Aim,
} from '../model/moduleInHand';
import { NOTHING_PATCHED } from '../model/patched';
import { PALETTE } from '../model/cableColor';
import type { RackHand } from './api';
import { usePreference } from '../client/preferences';
import { cableHandling } from './hand/cableHandling';
import { EMPTY, type Held, type HandCore, type HandOptions } from './hand/held';
import { moduleHandling } from './hand/moduleHandling';

/** What is held as far as it still exists, and what the rack looks like with it: where it fits and what dropping it does. */
function useHeldIn(project: Project | undefined, held: Held) {
  // The cable, the jack or the module may have been removed by someone else in the meantime.
  const cable = useMemo(
    // A loose one needs no rack: it may be for the desk.
    () => (held.cable && heldCable(project ?? NOTHING_PATCHED, held.cable) ? held.cable : null),
    [project, held.cable],
  );
  const modules = useMemo(
    () => (project && held.modules && handStillExists(project, held.modules) ? held.modules : null),
    [project, held.modules],
  );
  const shown = useMemo(() => project && projectWithHand(project, modules), [project, modules]);
  const places = useMemo(() => (shown && modules ? fittingPlaces(shown, modules) : []), [shown, modules]);
  const fitting = useMemo(
    () => (shown && modules ? stretchesOf(shown, modules, places) : []),
    [shown, modules, places],
  );
  const drop = useMemo(
    () => (shown && modules ? planDrop(shown, modules, held.aim) : null),
    [shown, modules, held.aim],
  );
  const hand = useMemo(
    (): RackHand =>
      cable ? { kind: 'cable', cable } : modules && drop ? { kind: 'modules', modules, drop } : { kind: 'empty' },
    [cable, modules, drop],
  );
  return { hand, shown, fitting, places };
}

/**
 * What the user carries, from picking it up to putting it down. All of it lives here until then: the project only ever
 * changes when a plug goes in or modules are put down, with one save each.
 */
export function useHand(options: HandOptions) {
  const { project, canChange, change, carryOut, refuse } = options;
  const [held, setHeld] = useState(EMPTY);
  /** The hand as it is now. Two clicks can arrive before the first one is drawn. */
  const now = useRef(EMPTY),
    saving = useRef(false);
  const [missed, setMissed] = useState(0);
  /** The colour of the next cable. */
  const [color, setColor] = usePreference('cableColor', PALETTE[0]!);
  const hold = (next: Held) => {
    now.current = next;
    setHeld(next);
    setMissed(0);
  };
  const miss = () => setMissed(count => count + 1);

  /** Nothing else is taken or put down while a save is under way. */
  async function holding<Result>(work: () => Promise<Result>): Promise<Result> {
    saving.current = true;
    try {
      return await work();
    } finally {
      saving.current = false;
    }
  }

  const core: HandCore = {
    ...options,
    hold,
    miss,
    now: () => now.current,
    ready() {
      if (saving.current) return false;
      if (!canChange) refuse();
      return canChange;
    },
    save: (work, lead) => holding(() => change(work, lead)),
    send: (edit, carry) => holding(() => carryOut(edit, carry)),
  };

  return {
    ...useHeldIn(project, held),
    missed,
    color,
    missJack: miss,
    ...cableHandling(core),
    ...moduleHandling(core),
    putBack: () => {
      if (!saving.current) hold(EMPTY);
    },
    holding,
    /** What is in the hand is being saved where it was put: it is only shown there until then, and is not put back. */
    saving: () => saving.current,
    /** Chooses the colour of the next cable, and of the one in hand. */
    chooseColor(next: string) {
      setColor(next);
      if (now.current.cable) hold({ ...now.current, cable: recolorHand(now.current.cable, next) });
    },
    aim(aim: Aim) {
      if (now.current.modules && !saving.current && !sameAim(now.current.aim, aim)) {
        now.current = { ...now.current, aim };
        setHeld(now.current);
      }
    },
    currentAim: () => now.current.aim,
  };
}
export type HandControl = ReturnType<typeof useHand>;
