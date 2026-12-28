import { useEffect, useState } from 'react';
import type { Project } from '../generated/contracts';
import { oneModule, type Selection } from '../model/selection';
import { needsRack, sheetRules } from './sheets';

type Options = {
  /** With whatever is in the hand. */
  project: Project | undefined;
  carriesModules: boolean;
  hasRack: boolean;
  putBack(): void;
  select(selection: Selection): void;
  /** Another sheet, or none, is open now. */
  onChange(): void;
};

/**
 * The one sheet open above the rack, and the module the camera stays with. Both have a panel of their own, and there is
 * room for one: whichever was asked for last is in front.
 */
export function useSheets({ project, carriesModules, hasRack, putBack, select, onChange }: Options) {
  const [sheet, setSheet] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [under, setUnder] = useState(false);
  // Modules in the hand need the whole rack.
  useEffect(() => {
    if (carriesModules) setFocused(null);
  }, [carriesModules]);
  const focusedId = !carriesModules && focused && project?.instances.some(({ id }) => id === focused) ? focused : null;
  // A sheet that was open when a module came into focus waits under it, unless it lies over the whole rack and has been
  // closed for that: it stays open, with all it is about, and is there again afterwards.
  const front = focusedId !== null && under ? null : sheet;
  const openSheet = (id: string | null) => {
    // Asking for the sheet that waits under the focus brings it back.
    if (id && id === sheet && front !== sheet) return focus(null);
    if (id && !sheetRules(id).keepsHand) putBack();
    setSheet(id);
    setUnder(false);
    onChange();
  };
  const focus = (id: string | null) => {
    if (id && sheet) {
      if (sheetRules(sheet).covers) openSheet(null);
      else setUnder(true);
    }
    setFocused(id);
    // After stepping back it stays selected, so that one sees where it was.
    if (id ?? focusedId) select(oneModule((id ?? focusedId)!));
  };
  // A sheet about the rack would go on covering the desk once the rack is gone.
  useEffect(() => {
    if (!hasRack && needsRack(sheet)) openSheet(null);
  }, [hasRack, sheet]);
  return { sheet, frontSheet: front, openSheet, focusedId, focus, setFocused };
}
