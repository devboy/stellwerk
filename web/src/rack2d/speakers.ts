import { HP_MM, SPEAKERS, type Definition } from '../generated/contracts.ts';
import { SPEAKER_JACKS } from '../model/desk/cables.ts';
import { cableRings } from '../model/jackRing.ts';
import type { DeskScene } from '../views/desk';
import type { Bounds } from './camera';
import type { GearLayout } from './gearLayout.ts';

/** The front of a speaker, at half its size, with its input at the foot where 3D has it. */
export const SPEAKER_MM = { width: 132, height: 184, jack: { x: 20, y: 163 } };
const { width: WIDTH_MM, height: HEIGHT_MM, jack } = SPEAKER_MM,
  CLEAR_MM = 50;

/**
 * Whether the flat view shows the speakers: while they matter, with a cable in one of them or with one in the hand that
 * could still end there, which a cable with no end plugged always can. Otherwise it draws racks and devices only.
 */
export function speakersShown(desk: DeskScene): boolean {
  if (desk.cables.some(({ from, to }) => from.thing === SPEAKERS || to.thing === SPEAKERS)) return true;
  const atHand = desk.things.find(({ id }) => id === desk.atHand);
  if (!desk.cableInHand || atHand?.kind !== 'rack') return false;
  const ringOf = cableRings(atHand.project, desk, null);
  return SPEAKER_JACKS.some(({ id }) => {
    const ring = ringOf({ instanceId: SPEAKERS, portId: id });
    return !!ring && ring.strength === 'strong' && !ring.stacked;
  });
}

const plate = (port: (typeof SPEAKER_JACKS)[number]): Definition => ({
  id: `${SPEAKERS}.${port.id}`,
  manufacturer: '',
  model: 'Speaker',
  variant: '',
  hp: WIDTH_MM / HP_MM,
  panelHeightMm: HEIGHT_MM,
  finish: 'black',
  ports: [{ ...port, xMm: jack.x, yMm: jack.y, diameterMm: 15 }],
  controls: [],
  screens: [],
  screws: [],
  sources: [],
});

/** The two speakers as plates beyond both ends of the board, above what lies on it, each with its jack. */
export function speakerLayout({ x, y, width }: Bounds): GearLayout {
  const top = y - HEIGHT_MM - CLEAR_MM;
  const parts = SPEAKER_JACKS.map((port, index) => {
    const panel = { x: index ? x + width : x - WIDTH_MM, y: top, width: WIDTH_MM, height: HEIGHT_MM };
    return { side: port.id, definition: plate(port), panel, plate: panel };
  });
  return {
    parts,
    extent: { x: x - WIDTH_MM, y: top, width: width + 2 * WIDTH_MM, height: HEIGHT_MM },
    color: '#222426',
    corner: 8,
  };
}
