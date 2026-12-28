/** The one holder of desks of this page, over its backend. */
import { backend } from '../../backend/index.ts';
import { createDeskHolder } from './deskHolder.ts';
import { pageNews } from './pageNews.ts';

export const pageDesks = createDeskHolder(
  { loadDesks: () => backend().loadDesks(), changeDesk: change => backend().changeDesk(change) },
  pageNews,
);
