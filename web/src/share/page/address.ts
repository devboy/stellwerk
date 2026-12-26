/** Where a page will be on the web. Previews need the whole address, because networks fetch the picture on their own. */
export type Address = { url: string | null; problem?: string };

/** Names that only mean something in one's own network. */
const AT_HOME = new Set(['localhost', 'local', 'localdomain', 'lan', 'home', 'internal', 'intranet', 'corp', 'arpa']);

/** Numbers instead of a name lead to one computer, mostly to one's own; browsers write all their spellings with dots. */
function isPublic(hostname: string): boolean {
  const ending = hostname.split('.').slice(1).at(-1) ?? '';
  return /^[a-z][a-z0-9-]+$/.test(ending) && !AT_HOME.has(ending);
}

export function readAddress(typed: string): Address {
  const text = typed.trim();
  if (!text) return { url: null };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { url: null, problem: 'This is not a web address' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { url: null, problem: 'This is not a web address' };
  url.hostname = url.hostname.replace(/\.$/, '');
  if (!isPublic(url.hostname)) return { url: null, problem: 'Others cannot reach this address' };
  url.hash = url.search = url.username = url.password = '';
  url.pathname = url.pathname.replace(/(^|\/)index\.html$/, '$1').replace(/\/*$/, '/');
  return { url: url.href };
}
