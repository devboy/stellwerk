import { NOT_LAST } from '../../client/history/history.ts';
import { leftDeskWords } from '../../model/desk/leftDesk.ts';
import type { Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';

/** What one leaves for a desk of its own, with the way back. An empty desk is not kept, so nothing is left of it. */
function leftBehind(workbench: Workbench, planner: () => Planner) {
  const open = planner().open,
    { deskName, desk, bare } = workbench;
  // A desk with a name is what one left, whatever stands on it; else it is the rack at hand, if there is one. The name is
  // read off the desk itself, as the workbench names none while a new desk is being chosen.
  if (open && !desk?.name) return { name: open.name, back: () => planner().openRack(open.id) };
  const name = desk?.name || (bare ? null : deskName);
  return name && desk ? { name, back: () => workbench.openDesk(desk.id) } : null;
}

/** Says where what one had in view is now, to one who left it for another desk, after whatever else is to be said. */
function sayLeft(workbench: Workbench, left: { name: string; undo(): unknown } | null, also?: string | null) {
  const moved = left && leftDeskWords(left.name, workbench.rackForDesk),
    text = [also, moved].filter(Boolean).join(' ');
  if (text) workbench.notify({ text, ...(moved && { action: { label: 'Undo', run: () => void left!.undo() } }) });
}

/** Makes a rack and opens it. Who left a desk for a new one hears where that is, with the way back. */
export async function startRack(
  workbench: Workbench,
  /** The planner as it is when it is asked. */ planner: () => Planner,
  make: () => Promise<string | null>,
  /** What else there is to say about the rack that was made. */ also?: string | null,
): Promise<boolean> {
  const left = leftBehind(workbench, planner),
    made = await make();
  if (made) {
    // Making a rack is no step, so what is noted is the one that was next when it had been made.
    // Nobody waits for it here: the sheet that asked for the rack closes on the answer of this.
    const then = left && workbench.nextStep();
    sayLeft(
      workbench,
      left && {
        name: left.name,
        undo: async () => {
          if (planner().open?.id !== made || (await workbench.nextStep()) !== (await then))
            return workbench.notify({ text: NOT_LAST, tone: 'problem' });
          await left.back();
          await planner().remove(made);
        },
      },
      also,
    );
  }
  return !!made;
}

/** Opens a new desk with nothing on it. It is kept once something stands there. */
export async function startDesk(workbench: Workbench, planner: () => Planner): Promise<boolean> {
  const left = leftBehind(workbench, planner);
  if (!(await workbench.openDesk(crypto.randomUUID()))) return false;
  workbench.camera({ to: 'desk' });
  if (left) sayLeft(workbench, { name: left.name, undo: left.back });
  return true;
}
