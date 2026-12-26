import type { Definition } from '../generated/contracts';

export type GodfatherGroupMarking = {
  id: string;
  text: string;
  xMm: number;
  yMm: number;
  color: string;
  sizeMm?: number;
};
export type GodfatherFieldMarking = GodfatherGroupMarking & { sizeMm: number };

export type GodfatherStyle = {
  definitionId: 'enjoy-electronics/the-godfather';
  inkColor: string;
  channelAccents: readonly [string, string, string, string];
  /** Engraved schematic identifiers; anchor rows come from existing channel controls. */
  groupMarkings: GodfatherGroupMarking[];
  fieldMarkings: GodfatherFieldMarking[];
};

const TARGET_ID = 'enjoy-electronics/the-godfather';
const CHANNEL_ACCENTS = ['#D8A35D', '#83B9B1', '#D46E59', '#A7B8C6'] as const;

/** Schematic lettering for the authored Godfather panel; it never affects hardware or anchors. */
export function getGodfatherStyle(definition: Definition): GodfatherStyle | undefined {
  if (definition.id !== TARGET_ID) return undefined;

  const groupMarkings = [1, 2, 3, 4].flatMap(channel => {
    const anchor = definition.controls.find(control => control.id === `ch${channel}Level`);
    return anchor
      ? [
          {
            id: `ch${channel}Group`,
            text: `CH ${channel}`,
            xMm: 5,
            yMm: anchor.yMm - 7.5,
            color: '#F4EBDD',
            sizeMm: 3.0,
          },
        ]
      : [];
  });

  return {
    definitionId: TARGET_ID,
    inkColor: '#F4E9D8',
    channelAccents: CHANNEL_ACCENTS,
    groupMarkings,
    fieldMarkings: [
      { id: 'masterEffects', text: 'MASTER EFFECTS', xMm: 162, yMm: 26, sizeMm: 3.2, color: '#F4EBDD' },
      { id: 'reverb', text: 'REVERB', xMm: 177.5, yMm: 66, sizeMm: 2.8, color: '#F4EBDD' },
      { id: 'delay', text: 'DELAY', xMm: 178.5, yMm: 93.5, sizeMm: 2.8, color: '#F4EBDD' },
      { id: 'lfo1', text: 'LFO 1', xMm: 235, yMm: 66, sizeMm: 2.8, color: '#F4EBDD' },
      { id: 'lfo2', text: 'LFO 2', xMm: 235, yMm: 93.5, sizeMm: 2.8, color: '#F4EBDD' },
      { id: 'patchBay', text: 'PATCH BAY', xMm: 260, yMm: 10, sizeMm: 3.2, color: '#F4EBDD' },
    ],
  };
}
