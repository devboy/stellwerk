import { useEffect, useState } from 'react';
import type { Project } from '../generated/contracts';
import { oneModule, type Selection } from '../model/selection';
import { sheetRules } from './sheets';

type Options = {
  /** With whatever is in the hand. */
  project: Project | undefined;
  carriesModules: boolean;
  putBack(): void;
  select(selection: Selection): void;
  /** Another sheet, or none, is open now. */
  onChange(): void;
};

/** The one sheet open above the rack, and the module the camera stays with. Both have a panel of their own, and there is room for one. */
export function useSheets({ project, carriesModules, putBack, select, onChange }: Options) {
  const [sheet, setSheet] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  // Modules in the hand need the whole rack.
  useEffect(() => {
    if (carriesModules) setFocused(null);
  }, [carriesModules]);
  const focusedId = !carriesModules && focused && project?.instances.some(({ id }) => id === focused) ? focused : null;
  const openSheet = (id: string | null) => {
    if (id && !sheetRules(id).keepsHand) putBack();
    setSheet(id);
    onChange();
  };
  const focus = (id: string | null) => {
    if (id && sheet) openSheet(null);
    setFocused(id);
    // After stepping back it stays selected, so that one sees where it was.
    if (id ?? focusedId) select(oneModule((id ?? focusedId)!));
  };
  return { sheet, openSheet, focusedId, focus, setFocused };
}
