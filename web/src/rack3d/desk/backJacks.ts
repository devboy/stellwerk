/** Where the jacks of a folded-up back are and what is in them, without anything to draw. */
import type { Definition, Port } from '../../generated/contracts.ts';
import type { DeskCableView } from '../../views/desk.ts';
import type { CableSide } from '../../model/cableInHand.ts';

export type BackJack = {
  port: Port;
  /** From the middle of the hinge: x to the right, y up the flap. */
  x: number;
  y: number;
  radius: number;
  /** The kept cable whose plug is in it. */
  plug: { cable: string; side: CableSide; color: string } | null;
};

const PLAIN_COLOR = '#c68d57';
/** Under a pointer, a jack is at least this wide, and a little wider than it is drawn. */
const LEAST_RADIUS_MM = 6,
  SLACK_MM = 2;

/** `face` is the raised back as `gearFace` draws it; `skipped` is the kept cable that is in the hand. */
export function backJacks(
  face: Definition,
  widthMm: number,
  thing: string,
  cables: readonly DeskCableView[],
  skipped: string | null,
): BackJack[] {
  const plugs = new Map<string, NonNullable<BackJack['plug']>>();
  for (const cable of cables) {
    if (cable.id === skipped) continue;
    for (const side of ['from', 'to'] as const) {
      const end = cable[side];
      if (end.thing === thing && !cable.loose[side])
        plugs.set(end.port, { cable: cable.id, side, color: cable.color ?? PLAIN_COLOR });
    }
  }
  return face.ports.map(port => ({
    port,
    x: port.xMm - widthMm / 2,
    y: face.panelHeightMm - port.yMm,
    radius: (port.diameterMm ?? LEAST_RADIUS_MM * 2) / 2,
    plug: plugs.get(port.id) ?? null,
  }));
}

/** The jack nearest to this point of the flap, if within its own size or the pointer's slop. */
export function jackAt(jacks: readonly BackJack[], x: number, y: number, slopMm = 0): BackJack | null {
  const away = (jack: BackJack) => Math.hypot(jack.x - x, jack.y - y);
  const near = jacks.filter(jack => away(jack) <= Math.max(Math.max(jack.radius, LEAST_RADIUS_MM) + SLACK_MM, slopMm));
  return near.sort((a, b) => away(a) - away(b))[0] ?? null;
}
