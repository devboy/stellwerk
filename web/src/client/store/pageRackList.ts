/** The one list of racks of this page, over its backend. */
import { backend } from '../../backend/index.ts';
import { pageNews } from './pageNews.ts';
import { createRackList } from './rackList.ts';

export const pageRackList = createRackList(
  {
    loadPlanning: () => backend().loadPlanning(),
    savePlanning: request => backend().savePlanning(request),
    addVersion: request => backend().addVersion(request),
    restorePlanning: () => backend().restorePlanning(),
    openRackFile: request => backend().openRackFile(request),
  },
  pageNews,
);
