import type { Row } from '../generated/contracts.ts';

const plain = (text: string) =>
  text
    .toLocaleLowerCase()
    .replace(/\bhp\b/g, ' ')
    .replace(/[,.;:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Reads a place such as "Top 1, HP 12", "middle 10" or only "10" for the row the module is in. A row's name may itself end in
 * a number, so the longest name that fits wins. Null if it names no place in the case.
 */
export function readPlace(
  text: string,
  rows: readonly Row[],
  currentRowId: string | undefined,
): { rowId: string; xHp: number } | null {
  const said = plain(text),
    named = rows
      .map(row => ({ row, name: plain(row.label) }))
      .filter(({ name }) => said === name || said.startsWith(`${name} `))
      .sort((a, b) => b.name.length - a.name.length)[0];
  const row = named?.row ?? rows.find(({ id }) => id === currentRowId),
    rest = named ? said.slice(named.name.length).trim() : said;
  if (!row || !/^\d*$/.test(rest) || (!named && !rest)) return null;
  const xHp = Number(rest || 0);
  return xHp < row.capacityHp ? { rowId: row.id, xHp } : null;
}
