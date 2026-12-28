/** When something this page holds may no longer be what is stored. */
import { onSavedElsewhere, onSavedHere } from '../../backend/windows.ts';
import type { ListNews } from './rackList.ts';

/** This window, the others, and coming back to this one. */
export const pageNews: ListNews = look => {
  window.addEventListener('focus', look);
  // Also what was saved in this window past the store, as a deletion that is taken back.
  const unheard = [onSavedElsewhere(look), onSavedHere(look)];
  return () => {
    window.removeEventListener('focus', look);
    unheard.forEach(stop => stop());
  };
};
