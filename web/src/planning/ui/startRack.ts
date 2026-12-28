import { NOT_LAST } from '../../client/history/history.ts';
import { leftDeskWords } from '../../model/desk/leftDesk.ts';
import type { Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';

/** What one leaves for a desk of its own, with the way back. An empty desk is not kept, so nothing is left of it. */
function leftBehind(workbench: Workbench, planner: () => Planner) {
  const open = planner().open,
    { deskName, namedDesk, desk } = workbench;
  // A desk with a name is what one left, whatever stands on it; else it is the rack at hand, if there is one.
  if (open && !namedDesk) return { name: open.name, back: () => planner().openRack(open.id) };
  return deskName !== null && (namedDesk || !workbench.bare) && desk
    ? { name: deskName, back: () => workbench.openDesk(desk.id) }
    : null;
}

/** Says where what one had in view is now, to one who left it for another desk. */
function sayLeft(workbench: Workbench, name: string, undo: () => unknown) {
  const words = leftDeskWords(name, workbench.rackForDesk);
  if (words) workbench.notify({ text: words, action: { label: 'Undo', run: () => void undo() } });
}

/** Makes a rack and opens it. Who left a desk for a new one hears where that is, with the way back. */
export async function startRack(
  workbench: Workbench,
  /** The planner as it is when it is asked. */ planner: () => Planner,
  make: () => Promise<string | null>,
): Promise<boolean> {
  const left = leftBehind(workbench, planner),
    made = await make();
  if (made && left) {
    // Making a rack is no step, so what is noted is the one that was next when it had been made.
    // Nobody waits for it here: the sheet that asked for the rack closes on the answer of this.
    const then = workbench.nextStep();
    sayLeft(workbench, left.name, async () => {
      if (planner().open?.id !== made || (await workbench.nextStep()) !== (await then))
        return workbench.notify({ text: NOT_LAST, tone: 'problem' });
      await left.back();
      await planner().remove(made);
    });
  }
  return !!made;
}

/** Opens a new desk with nothing on it. It is kept once something stands there. */
export async function startDesk(workbench: Workbench, planner: () => Planner): Promise<boolean> {
  const left = leftBehind(workbench, planner);
  if (!(await workbench.openDesk(crypto.randomUUID()))) return false;
  workbench.camera({ to: 'desk' });
  if (left) sayLeft(workbench, left.name, left.back);
  return true;
}
