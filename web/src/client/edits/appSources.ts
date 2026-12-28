/** The sources of an edit that every page of the app has alike. */
import { backend } from '../../backend/index.ts';
import { RACK_ID } from '../../planning/model/workspace.ts';
import { loadGear } from '../gear.ts';
import { libraryModule, listedLibrary, loadModules } from '../library.ts';
import { pageRackList } from '../store/pageRackList.ts';
import type { Sources } from './createEdits.ts';

export const appSources: Pick<Sources, 'library' | 'gear' | 'deleted' | 'stored'> = {
  library: {
    list: listedLibrary,
    load: async ids => {
      await loadModules(ids);
      return ids.flatMap(id => libraryModule(id) ?? []);
    },
  },
  gear: loadGear,
  deleted: pageRackList.deletedRacks,
  stored: async ids =>
    new Map(
      await Promise.all(
        ids.map(async id => {
          const { project } = await backend().loadRack({ rack: id === RACK_ID ? undefined : id });
          return [id, project] as const;
        }),
      ),
    ),
};
