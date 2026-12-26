/** Where a share link keeps its rack: behind the "#", which no server ever sees. */
const PREFIX = '#r=';

/** From this length on many apps cut a link short or refuse it; then a file is the better way. */
export const LONGEST_SENSIBLE = 8000;

export const linkCode = (hash: string): string | null =>
  hash.startsWith(PREFIX) && hash.length > PREFIX.length ? hash.slice(PREFIX.length) : null;
export const linkTo = (page: string, code: string) => `${page}${PREFIX}${code}`;
/** Takes the rack out of the address, once it has been dealt with. */
export const withoutLink = () =>
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
