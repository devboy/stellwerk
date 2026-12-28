/** What the program is started with, and so which pages may connect to it. */
import { parseArgs } from 'node:util';
import { PUBLIC_PAGE } from '../src/agent/wire/protocol.ts';

export const HELP = `stellwerk-mcp: lets a coding agent patch in the Stellwerk page you have open (MCP server on stdio).

Usage: stellwerk-mcp [--page <origin>]

  --page <origin>  Also accept a page served from this one origin, for a build of Stellwerk that you serve
                   yourself, e.g. --page http://127.0.0.1:8000. Without it only ${PUBLIC_PAGE} may connect.
  --help           Show this.
`;

export type Args = { help: true } | { help: false; origins: readonly string[] } | { error: string };

export function readArgs(argv: readonly string[]): Args {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: { page: { type: 'string', multiple: true }, help: { type: 'boolean' } },
    }));
  } catch (error) {
    return { error: (error as Error).message };
  }
  if (values.help) return { help: true };
  const [page, another] = values.page ?? [];
  if (page === undefined) return { help: false, origins: [PUBLIC_PAGE] };
  if (another !== undefined) return { error: '--page names one origin and may be given once' };
  // Only the form a browser sends in `Origin` can ever match: no path, no wildcard, no default port.
  if (!/^https?:\/\/[^*]+$/.test(page) || URL.parse(page)?.origin !== page)
    return { error: `--page takes an exact origin such as http://127.0.0.1:8000, not "${page}"` };
  return { help: false, origins: [PUBLIC_PAGE, page] };
}
