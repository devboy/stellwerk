import { changePreference, usePreference } from '../client/preferences.ts';

type Taken = Readonly<Record<string, string>>;
const NONE: Taken = {};

/** The faceplate that was last taken for each module, by the module's id. It is offered first the next time. */
export const useLastPanels = () => usePreference<Taken>('panels', NONE)[0];

export const tookPanel = (definitionId: string, variant: string) =>
  changePreference<Taken>('panels', NONE, last => ({ ...last, [definitionId]: variant }));
