import { CASE_MODE, definitionOfSheet, HISTORY } from './api.ts';

/** What an open sheet means for the rest of the studio. */
type Rules = {
  /** It belongs to working in the rack, so whatever is in the hand stays there. */
  keepsHand?: true;
  /** It lies over the whole rack, so nothing in it is pointed at. */
  covers?: true;
  /** It lists what can be found, so the cables step back. */
  searches?: true;
};

/** The workbench's own sheets. Those of features have none of these rules: they empty the hand and lie beside the rack. */
const SHEETS: Readonly<Record<string, Rules>> = {
  search: { keepsHand: true, covers: true, searches: true },
  modules: { covers: true, searches: true },
  keys: { keepsHand: true, covers: true },
  display: { keepsHand: true },
  place: { keepsHand: true },
  about: { keepsHand: true },
  library: { covers: true },
  'library:import': { covers: true },
  case: { covers: true },
};

export const sheetRules = (sheet: string | null): Rules => (sheet !== null && SHEETS[sheet]) || {};

/** The sheets about the rack in view, of the workbench and of its features. */
const OF_RACK: ReadonlySet<string> = new Set([
  ...['modules', 'place', 'library', 'library:import', 'case', CASE_MODE, HISTORY, 'photo'],
  ...['planning.facts', 'planning.compare', 'planning.patches', 'planning.new-rack', 'planning.import'],
]);

export const needsRack = (sheet: string | null): boolean =>
  sheet !== null && (OF_RACK.has(sheet) || definitionOfSheet(sheet) !== undefined);
