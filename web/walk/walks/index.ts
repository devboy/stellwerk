/** Every walk, in the order of the night. */
import type { Walk } from '../walk.ts';
import { arrivals } from './arrivals.ts';
import { comingBack } from './comingBack.ts';
import { decorations } from './decorations.ts';
import { earlyPickUp } from './earlyPickUp.ts';
import { firstVisit } from './firstVisit.ts';
import { lists } from './lists.ts';
import { lookAround } from './lookAround.ts';
import { openTab } from './openTab.ts';
import { ownRack } from './ownRack.ts';
import { patching } from './patching.ts';
import { rings } from './rings.ts';
import { sharedLink } from './sharedLink.ts';
import { speakers } from './speakers.ts';
import { studioThings } from './studioThings.ts';
import { twoRacks } from './twoRacks.ts';

export const WALKS: Record<string, Walk> = {
  firstVisit,
  lookAround,
  patching,
  earlyPickUp,
  twoRacks,
  sharedLink,
  lists,
  ownRack,
  comingBack,
  openTab,
  arrivals,
  speakers,
  rings,
  studioThings,
  decorations,
};
