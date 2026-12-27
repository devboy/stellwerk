/** The one carrier of edits of the studio, and how the views get it. */
import { createContext, useContext } from 'react';
import { appSources } from '../client/edits/appSources.ts';
import { createEdits, type Edits, type Racks, type Sources } from '../client/edits/createEdits.ts';
import { rackNameOf } from '../client/rackNames.ts';
import { footprintsOf } from '../desk/useFootprints.ts';

/** What only the workbench knows: whether and what may be changed at the moment an edit has its turn. */
export type Gate = Pick<Sources, 'mayChange' | 'lock'>;
export type StudioEdits = Edits & { gate: { current: Gate } };

export function createStudioEdits(racks: Racks): StudioEdits {
  const gate: StudioEdits['gate'] = { current: { mayChange: () => null, lock: () => null } };
  return {
    ...createEdits(racks, {
      ...appSources,
      names: rackNameOf,
      footprints: footprintsOf,
      mayChange: () => gate.current.mayChange(),
      lock: () => gate.current.lock(),
    }),
    gate,
  };
}

const EditsContext = createContext<StudioEdits | null>(null);
export const EditsProvider = EditsContext.Provider;
export const useEdits = () => useContext(EditsContext)!;
