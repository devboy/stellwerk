import { useEffect, useRef, useState } from 'react';
import type { Control, DeskOp, Gear } from '../generated/contracts.ts';
import { clickedOn, movedBy, notchesFor, type Position } from '../model/knobPosition.ts';
import type { Turn } from '../views/rackGesture.ts';
import { controlDisplayLabel } from '../model/libraryDraft.ts';

/** A control of a device as it is kept: of which thing, and where it stands. */
export type GearControl = { thing: string; control: string };
export type DeviceThing = { gear: Gear; values: Readonly<Record<string, Position>> };

/** So long keys may rest before what they turned counts as one turn, as on a module. */
const RESTS_MS = 500;
type Draft = GearControl & { value: Position | undefined };

const controlsOf = ({ top, back }: Gear): readonly Control[] => [...top.controls, ...back.controls];

/**
 * Turning knobs, pulling faders and clicking switches of gear, as on a module: the picture follows at once, and the desk
 * changes once, when the turn is over.
 */
export function useGearTurning(
  device: (thing: string) => DeviceThing | null,
  change: (ops: DeskOp[], title: string) => Promise<boolean>,
) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const now = useRef<Draft | null>(null),
    rest = useRef<number>(undefined),
    latest = useRef({ device, change });
  latest.current = { device, change };
  const hold = (next: Draft | null) => {
    now.current = next;
    setDraft(next);
  };
  const find = ({ thing, control }: GearControl) => {
    const turning = now.current,
      same = turning?.thing === thing && turning.control === control;
    if (!same && rest.current !== undefined) save();
    const held = latest.current.device(thing),
      found = held && controlsOf(held.gear).find(({ id }) => id === control);
    return found ? { held, control: found, value: same ? turning.value : held.values[control] } : null;
  };
  function save() {
    window.clearTimeout(rest.current);
    rest.current = undefined;
    const turn = now.current,
      held = turn && latest.current.device(turn.thing);
    if (!turn || !held) return;
    const { thing, control, value } = turn;
    if (held.values[control] === value) return hold(null);
    const named = controlsOf(held.gear).find(({ id }) => id === control)!;
    void latest.current
      .change(
        [{ set: { thing, ...(value === undefined ? { forget: [control] } : { values: { [control]: value } }) } }],
        `Set ${held.gear.model} ${controlDisplayLabel([...controlsOf(held.gear)], named)}`,
      )
      .then(() => {
        if (now.current === turn) hold(null);
      });
  }
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const turnTo = (at: GearControl, value: Position | undefined) => hold({ ...at, value });

  return {
    /** The values of a thing with the turn that is under way. */
    valuesOf(thing: string, kept: Readonly<Record<string, Position>>) {
      if (draft?.thing !== thing) return kept;
      const { [draft.control]: _, ...others } = kept;
      return draft.value === undefined ? others : { ...others, [draft.control]: draft.value };
    },
    draft,
    drag(at: GearControl): Turn {
      let start: ReturnType<typeof find> = null,
        notches = 0;
      return {
        by(dx, dy) {
          start ??= find(at);
          if (!start) return;
          const next = notchesFor(start.control, false, dx, dy, notches);
          if (next === notches) return;
          notches = next;
          turnTo(at, movedBy(start.control, start.value, next));
        },
        end: save,
        cancel: () => hold(null),
      };
    },
    nudge(at: GearControl, notches: number) {
      const found = find(at);
      if (!found) return;
      window.clearTimeout(rest.current);
      turnTo(at, movedBy(found.control, found.value, notches));
      rest.current = window.setTimeout(save, RESTS_MS);
    },
    click(at: GearControl) {
      const found = find(at);
      if (!found) return;
      turnTo(at, clickedOn(found.control, found.value));
      save();
    },
    forget(at: GearControl) {
      turnTo(at, undefined);
      save();
    },
  };
}
