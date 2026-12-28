import { leftDeskWords } from '../../model/desk/leftDesk.ts';
import type { Workbench } from '../../workbench/api';
import type { Planner } from '../usePlanner';

/** Makes a rack and opens it. Who left a desk for a new one hears where that is, with the way back. */
export async function startRack(
  workbench: Workbench,
  /** The planner as it is when it is asked. */ planner: () => Planner,
  make: () => Promise<string | null>,
): Promise<boolean> {
  const left = planner().open,
    words = left && leftDeskWords(left.name, workbench.rackForDesk),
    made = await make();
  if (made && left && words)
    workbench.notify({
      text: words,
      action: {
        label: 'Undo',
        run: () =>
          void planner()
            .openRack(left.id)
            .then(() => planner().remove(made)),
      },
    });
  return !!made;
}
