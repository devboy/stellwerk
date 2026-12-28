/** The cables between things, as lines of the list of the patch. */
import type { DeskEnd } from '../generated/contracts.ts';
import { PALETTE } from '../model/cableColor.ts';
import type { DeskCableView } from '../views/desk.ts';

export type PatchLine = { id: string; color: string; title: string; detail: string; choose(): void };

export const patchLines = (
  cables: readonly DeskCableView[],
  name: (end: DeskEnd) => string,
  choose: (cableId: string) => void,
): PatchLine[] =>
  cables.map(cable => ({
    id: cable.id,
    color: cable.color ?? PALETTE[0]!,
    title: `${name(cable.from)} ${cable.joint} ${name(cable.to)}`,
    detail: [
      ...(['from', 'to'] as const).map(side => (cable.loose[side] ? `Loose: was ${name(cable[side])}` : '')),
      cable.words ?? '',
      cable.hint ?? '',
      cable.annotation ?? '',
    ]
      .filter(Boolean)
      .join(' · '),
    choose: () => choose(cable.id),
  }));
