import { useCallback, useMemo, useState } from 'react';
import type { Project } from '../generated/contracts';
import type { ModulePart, SelectionBox } from '../views/scene';
import { cableIds, existing, moduleIds, NOTHING, type Selection } from '../model/selection';

export type MenuField = 'tags' | 'note';

/**
 * What is selected: modules or cables, and on one module a jack or control. With it go the box being drawn around
 * modules and the field of the cable menu that was asked for, which another selection ends.
 */
export function useSelection(project: Project | undefined) {
  const [selected, setSelected] = useState<{ selection: Selection; part: ModulePart | null }>({
    selection: NOTHING,
    part: null,
  });
  const [box, setBox] = useState<SelectionBox | null>(null);
  const [menuField, setMenuField] = useState<{ field: MenuField; serial: number } | null>(null);
  const selection = useMemo(
    () => (project ? existing(project, selected.selection) : NOTHING),
    [project, selected.selection],
  );
  const part =
    selection.kind === 'modules' && selected.part && selection.ids.includes(selected.part.instanceId)
      ? selected.part
      : null;
  const select = useCallback((next: Selection, nextPart: ModulePart | null = null) => {
    setSelected({ selection: next, part: nextPart });
    setMenuField(null);
  }, []);
  const selectedIds = useMemo(() => new Set([...moduleIds(selection), ...(box?.ids ?? [])]), [selection, box]);
  const selectedCables = useMemo(() => new Set(cableIds(selection)), [selection]);
  return {
    selection,
    part,
    select,
    selectedIds,
    selectedCables,
    box,
    menuField,
    editMenu: (field: MenuField) => setMenuField(last => ({ field, serial: (last?.serial ?? 0) + 1 })),
    /** A box while it is drawn; once done, what is in it is added to the selected modules. */
    drawBox(next: SelectionBox | null) {
      if (!next?.done) {
        setBox(next);
        return;
      }
      setBox(null);
      const ids = [...new Set([...moduleIds(selection), ...next.ids])];
      if (ids.length) select({ kind: 'modules', ids, primary: next.ids.at(-1) ?? ids[0]! });
    },
  };
}
