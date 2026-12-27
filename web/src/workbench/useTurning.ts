import { useEffect, useMemo, useRef, useState } from 'react';
import type { Instance, Project } from '../generated/contracts';
import { setControlValue } from '../model/commands';
import { clickedOn, movedBy, notchesFor, type Position } from '../model/knobPosition';
import { indexProject } from '../model/projectIndex';
import type { Workbench } from './api';

/** A turn that is under way: the control, and where it stands by now. */
type Draft = { instanceId: string; controlId: string; value: Position | undefined };

/** So long keys and the wheel may rest before what they turned counts as one turn. */
const RESTS_MS = 500;

const applied = (project: Project, { instanceId, controlId, value }: Draft) =>
  setControlValue(project, instanceId, controlId, value);

/**
 * Turning knobs, pulling sliders and clicking switches. The picture follows at once; the project changes once, when the
 * turn is over, so that one turn is one undo.
 */
export function useTurning(project: Project | undefined, carryOut: Workbench['carryOut']) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const now = useRef<Draft | null>(null),
    rest = useRef<number>(undefined),
    latest = useRef({ project, carryOut });
  latest.current = { project, carryOut };
  const hold = (next: Draft | null) => {
    now.current = next;
    setDraft(next);
  };
  const save = () => {
    window.clearTimeout(rest.current);
    rest.current = undefined;
    const turn = now.current;
    if (!turn) return;
    const { instanceId: instance, controlId: control, value } = turn;
    void latest.current
      .carryOut(
        value === undefined
          ? { name: 'forget_knob', params: { instance, control } }
          : { name: 'set_knob', params: { instance, control, value } },
      )
      .then(() => {
        if (now.current === turn) hold(null);
      });
  };
  useEffect(() => () => window.clearTimeout(rest.current), []);

  /** The control as it stands now. A turn of another one that was still resting is over. */
  const find = (instanceId: string, controlId: string) => {
    const turning = now.current,
      same = turning?.instanceId === instanceId && turning.controlId === controlId;
    if (!same && rest.current !== undefined) save();
    const { project } = latest.current,
      index = project && indexProject(project),
      instance: Instance | undefined = index?.instances.get(instanceId),
      control = index?.definitionOf(instanceId)?.controls.find(({ id }) => id === controlId);
    if (!instance || !control) return null;
    return { instance, control, value: same ? turning.value : instance.values[controlId] };
  };
  const turnTo = (instanceId: string, controlId: string, value: Position | undefined) =>
    hold({ instanceId, controlId, value });

  const shown = useMemo(() => project && draft && applied(project, draft), [project, draft]);
  return {
    /** The project with the turn that is under way in it. */
    shown: shown ?? project,
    /** A drag on the control, in pixels from where it began. */
    drag(instanceId: string, controlId: string) {
      let start: ReturnType<typeof find> = null,
        notches = 0;
      return {
        by(dx: number, dy: number) {
          start ??= find(instanceId, controlId);
          if (!start) return;
          const next = notchesFor(start.control, start.instance.rotationDeg === 180, dx, dy, notches);
          if (next === notches) return;
          notches = next;
          // Once turned it stays noted, also back where it began, so that its row does not come and go.
          turnTo(
            instanceId,
            controlId,
            next || start.value === undefined ? movedBy(start.control, start.value, next) : start.value,
          );
        },
        end: save,
        cancel: () => hold(null),
      };
    },
    /** So many notches up or down, from a key or the wheel. */
    nudge(instanceId: string, controlId: string, notches: number) {
      const found = find(instanceId, controlId);
      if (!found) return;
      window.clearTimeout(rest.current);
      turnTo(instanceId, controlId, movedBy(found.control, found.value, notches));
      rest.current = window.setTimeout(save, RESTS_MS);
    },
    /** On to the next marked position. */
    click(instanceId: string, controlId: string) {
      const found = find(instanceId, controlId);
      if (!found) return;
      turnTo(instanceId, controlId, clickedOn(found.control, found.value));
      save();
    },
    /** Back to "not noted". */
    forget(instanceId: string, controlId: string) {
      turnTo(instanceId, controlId, undefined);
      save();
    },
  };
}
export type Turning = ReturnType<typeof useTurning>;
