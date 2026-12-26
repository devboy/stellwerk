import { NOTHING, type Selection } from '../model/selection';
import type { Workbench } from './api';
import { sheetRules } from './sheets';

type Room = {
  sheet: string | null;
  hand: { hand: { kind: string }; putBack(): void };
  showing: { shown: unknown; show(next: null): void };
  focusedId: string | null;
  selection: Selection;
  tagFilter: { cables: unknown; clear(): void };
  lost: boolean;
  openSheet: Workbench['openSheet'];
  focus: Workbench['focus'];
  select(selection: Selection): void;
  camera: Workbench['camera'];
};

/** One step back: leaves whatever is on top, one thing at a time. */
export function stepBack({
  sheet,
  hand,
  showing,
  focusedId,
  selection,
  tagFilter,
  lost,
  openSheet,
  focus,
  select,
  camera,
}: Room): void {
  // Anything in the hand while another sheet is open was taken there, so it goes back first.
  if (sheetRules(sheet).keepsHand) openSheet(null);
  else if (hand.hand.kind !== 'empty') hand.putBack();
  else if (sheet) openSheet(null);
  else if (showing.shown) showing.show(null);
  else if (focusedId) focus(null);
  else if (selection.kind !== 'nothing') select(NOTHING);
  else if (tagFilter.cables) tagFilter.clear();
  else if (lost) camera({ to: 'rack' });
}
