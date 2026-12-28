import type { Action, Workbench } from '../../workbench/api.ts';
import { notedPositions, positioningOf } from '../../model/knobPosition.ts';
import { indexProject } from '../../model/projectIndex.ts';

type Knob = { instanceId: string; controlId: string };

/** The keys on the module in focus: to the next knob, and turning the one that is chosen. */
export function knobActions({ rack, focusedId, turning, select, selection }: Workbench, chosen: Knob | null): Action[] {
  if (!rack || !focusedId) return [];
  const { instances, definitionOf } = indexProject(rack.project),
    controls = definitionOf(focusedId)?.controls ?? [],
    turnable = controls.filter(positioningOf);
  const next: Action = {
    id: 'knob.next',
    title: 'Next knob or switch of the module',
    group: 'Look around',
    keys: ['n'],
    repeats: true,
    // With a cable's menu up, N writes its note.
    when: () => turnable.length > 0 && selection.kind !== 'cables',
    run: () => {
      const { id } = turnable[(turnable.findIndex(({ id }) => id === chosen?.controlId) + 1) % turnable.length]!;
      select(selection, { instanceId: focusedId, kind: 'control', id });
    },
  };
  if (!chosen) return [next];
  const { instanceId, controlId } = chosen;
  const noted = notedPositions(instances.get(instanceId)!.values, controls).some(
    ({ control }) => control.id === controlId,
  );
  const turn = (id: string, title: string, keys: string[], notches: number): Action => ({
    id,
    title,
    group: 'Modules',
    keys,
    repeats: true,
    run: () => turning.nudge(instanceId, controlId, notches),
  });
  return [
    next,
    { ...turn('knob.up', 'Turn it up', ['arrowup', 'arrowright'], 1), hint: { label: 'Adjust', rank: 1 } },
    turn('knob.down', 'Turn it down', ['arrowdown', 'arrowleft'], -1),
    {
      id: 'knob.forget',
      title: 'Forget where it stands',
      group: 'Modules',
      keys: ['delete', 'backspace'],
      when: () => noted,
      run: () => turning.forget(instanceId, controlId),
      hint: { label: 'Forget', rank: 2 },
    },
  ];
}
