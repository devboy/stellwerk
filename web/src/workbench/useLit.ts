import { useMemo } from 'react';
import type { Project } from '../generated/contracts';
import { cablesToLight } from './highlighting';
import { sheetRules } from './sheets';
import type { useShowing } from './useShowing';

type Options = Omit<Parameters<typeof cablesToLight>[1], 'pointed' | 'searching' | 'shown'> & {
  saved: Project | undefined;
  showing: ReturnType<typeof useShowing>;
  sheet: string | null;
  /** A sheet waits under the focus: its light would fall on the module looked at. */
  aside: boolean;
  cablesShown: Parameters<typeof cablesToLight>[1]['shown'];
};

/** What is lit in the rack: what was asked to be shown, and the cables that stand out. */
export function useLit({ saved, showing, sheet, aside, hand, selection, part, focused, cablesShown, tagged }: Options) {
  const { searches } = sheetRules(sheet);
  const lit = aside || (showing.asked?.look === 'search' && !searches) ? null : showing.asked;
  const highlighted = useMemo(
    () =>
      saved
        ? cablesToLight(saved, {
            hand,
            pointed: showing.pointedCables,
            searching: !!searches,
            tagged,
            selection,
            part,
            focused,
            shown: cablesShown,
          })
        : null,
    [saved, selection, part, showing.pointedCables, hand, searches, focused, cablesShown, tagged],
  );
  return { lit, highlighted };
}
