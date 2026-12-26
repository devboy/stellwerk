import type { Project } from '../generated/contracts.ts';
import { cablesAt } from '../views/cableEmphasis.ts';
import type { CablesShown, ModulePart } from '../views/scene.ts';
import { cableIds, highlightedCables, type Selection } from '../model/selection.ts';
import type { Hand } from './api.ts';

/** What decides which cables matter right now. */
export type Looking = {
  hand: Hand['kind'];
  /** Cables that something in a layer points at. */
  pointed: ReadonlySet<string> | null;
  /** A list of modules or of results lies over the rack. */
  searching: boolean;
  /** The cables asked for by tag. */
  tagged: ReadonlySet<string> | null;
  selection: Selection;
  part: ModulePart | null;
  focused: boolean;
  shown: CablesShown;
};

const NONE: ReadonlySet<string> = new Set();

/** The cables that stand out while all others are dimmed, or null while nothing is dimmed. */
export function cablesToLight(
  project: Project,
  { hand, pointed, searching, tagged, selection, part, focused, shown }: Looking,
): ReadonlySet<string> | null {
  if (pointed) return pointed;
  // A cable in the hand is the only one that matters; those in the rack step back.
  if (hand === 'cable' || searching) return NONE;
  if (hand !== 'empty') return null;
  // What is asked for by tag is all that is shown, apart from what is selected.
  if (tagged) return new Set([...tagged, ...cableIds(selection)]);
  // Chosen cables stand out, so that one can see where they go.
  if (selection.kind === 'cables') return highlightedCables(selection);
  // Selecting modules leaves the picture as it is. Their cables only matter in focus, or when they are all there is to see.
  if (!focused && shown !== 'selected') return null;
  if (part?.kind === 'port') return cablesAt(project, { jack: { instanceId: part.instanceId, portId: part.id } });
  if (selection.kind !== 'modules') return highlightedCables(selection);
  const all = selection.ids.flatMap(id => [...(cablesAt(project, { instanceId: id }) ?? [])]);
  return all.length ? new Set(all) : null;
}
