/** What a link asks to look at: a rack or desk that it carries itself, or an example by its name. */
export type Asked = { code: string } | { example: string };

/** Both stand behind the "#", which no server ever sees. */
const CARRIED = '#r=',
  EXAMPLE = '#example=';

/** From this length on many apps cut a link short or refuse it; then a file is the better way. */
export const LONGEST_SENSIBLE = 8000;

/** What the address of the page asks for, given what is behind its "#". */
export function askedFor(hash: string): Asked | null {
  const behind = (prefix: string) => (hash.startsWith(prefix) ? hash.slice(prefix.length) : '');
  const code = behind(CARRIED),
    example = behind(EXAMPLE);
  return code ? { code } : example ? { example } : null;
}
export const linkTo = (page: string, asked: Asked) =>
  'code' in asked ? `${page}${CARRIED}${asked.code}` : `${page}${EXAMPLE}${asked.example}`;
/** Takes it out of the address, once it has been dealt with. */
export const withoutLink = () =>
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
