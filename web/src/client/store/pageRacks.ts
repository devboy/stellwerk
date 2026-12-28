/** The one holder of racks that are not in view of this page, over its backend. */
import { backend } from '../../backend/index.ts';
import { pageNews } from './pageNews.ts';
import { createRackHolder } from './rackHolder.ts';

/** So long a rack that nobody reads is still at hand, as while it is on its way onto the desk. */
const KEPT_MS = 60_000;

export const pageRacks = createRackHolder({ loadRack: request => backend().loadRack(request) }, pageNews, run => {
  const timer = setTimeout(run, KEPT_MS);
  return () => clearTimeout(timer);
});
