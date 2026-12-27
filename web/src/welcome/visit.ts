/** What the page found when it loaded, read before the app writes anything of its own. */
import { askedFor } from '../share/link/address';

function keptBefore() {
  try {
    return Object.keys(window.localStorage).some(key => key.startsWith('stellwerk.'));
  } catch {
    // Without storage an answer could not be kept either.
    return true;
  }
}

export const ARRIVED_WITH = {
  publicPage: import.meta.env.MODE === 'static',
  visitedBefore: keptBefore(),
  link: askedFor(window.location.hash) !== null,
};
