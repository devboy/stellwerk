import type { ParamsOf } from './list.ts';
import type { Planned, Snapshot } from './plan.ts';

export function renameDesk({ name }: ParamsOf<'rename_desk'>, { desk }: Snapshot): Planned {
  const wanted = name.trim();
  if (wanted === (desk.name ?? '')) return { racks: new Map(), ops: [] };
  return {
    racks: new Map(),
    ops: [{ rename: { name: wanted } }],
    title: wanted ? 'Renamed the desk' : 'Took the name off the desk',
  };
}
