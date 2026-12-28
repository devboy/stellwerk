/** The one list of racks of this page, over its backend. */
import { backend } from '../../backend/index.ts';
import { onSavedElsewhere, onSavedHere } from '../../backend/windows.ts';
import { createRackList, type ListNews } from './rackList.ts';

/** This window, the others, and coming back to this one. */
const news: ListNews = look => {
  window.addEventListener('focus', look);
  // Also what was saved in this window past the list, as a deletion that is taken back.
  const unheard = [onSavedElsewhere(look), onSavedHere(look)];
  return () => {
    window.removeEventListener('focus', look);
    unheard.forEach(stop => stop());
  };
};

export const pageRackList = createRackList(
  {
    loadPlanning: () => backend().loadPlanning(),
    savePlanning: request => backend().savePlanning(request),
    addVersion: request => backend().addVersion(request),
    restorePlanning: () => backend().restorePlanning(),
    openRackFile: request => backend().openRackFile(request),
  },
  news,
);
