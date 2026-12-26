import type { Definition, PointMm } from '../generated/contracts.ts';
import { HP_MM } from '../generated/contracts.ts';

/** The mounting screws of a module in panel millimetres. Where the definition doesn't say, they sit as its width suggests. */
export function panelScrews({
  hp,
  panelHeightMm,
  screws,
}: Pick<Definition, 'hp' | 'panelHeightMm' | 'screws'>): PointMm[] {
  if (screws) return screws;
  const width = hp * HP_MM;
  const columns = hp < 4 ? [width / 2] : hp < 8 ? [7.5] : [7.5, width - 7.8];
  return columns.flatMap(x => [3, panelHeightMm - 3].map(y => ({ x, y })));
}
