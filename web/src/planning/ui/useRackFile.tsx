import { useRef } from 'react';
import type { Action } from '../../workbench/api';
import type { Planner } from '../usePlanner';

/** A project file brings in a rack of its own, which is added to the racks and opened. */
export function useRackFile(planner: Planner | null) {
  const input = useRef<HTMLInputElement>(null);
  const actions: Action[] = [
    {
      id: 'import',
      title: 'Open a rack from a file…',
      words: 'import project yaml',
      group: 'Studio',
      run: () => {
        planner!.workbench.putBack();
        input.current?.click();
      },
    },
  ];
  return {
    actions: planner ? actions : [],
    input: (
      <input
        ref={input}
        type="file"
        accept=".yaml,.yml,.json,application/yaml,text/yaml"
        aria-label="Choose a rack file"
        hidden
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          planner!.workbench.openSheet(null);
          void planner!.addFile(file);
        }}
      />
    ),
  };
}
