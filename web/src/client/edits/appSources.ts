/** The sources of an edit that every page of the app has alike. */
import { backend } from '../../backend/index.ts';
import { deletedOnes } from '../../planning/model/workspace.ts';
import { loadGear } from '../gear.ts';
import { libraryModule, listedLibrary, loadModules } from '../library.ts';
import type { Sources } from './createEdits.ts';

export const appSources: Pick<Sources, 'library' | 'gear' | 'deleted'> = {
  library: {
    list: listedLibrary,
    load: async ids => {
      await loadModules(ids);
      return ids.flatMap(id => libraryModule(id) ?? []);
    },
  },
  gear: loadGear,
  deleted: async () => {
    const { workspace } = await backend().loadPlanning();
    return new Set(deletedOnes(workspace).versions.map(({ id }) => id));
  },
};
