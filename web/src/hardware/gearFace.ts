import { HP_MM, type Definition, type Gear, type GearBody, type GearFace } from '../generated/contracts.ts';

/**
 * What is drawn of a device: its top, its front if that carries something, its back as seen from behind, and the back
 * folded up for someone in front of it. That one has every jack straight above its real place, which is the back in a
 * mirror with its words the right way round.
 */
export type GearSide = 'top' | 'front' | 'back' | 'raised';
export const gearSides = (gear: Gear): GearSide[] => [
  'top',
  ...(gear.front ? (['front'] as const) : []),
  'back',
  'raised',
];

/** How deep the top is along its slope. */
export const topDepthMm = ({ depthMm, heightMm, frontHeightMm = heightMm }: GearBody) =>
  Math.hypot(depthMm, heightMm - frontHeightMm);

/** The back in a mirror. What travels to the left travels to the right in it. */
function mirrored({ ports, controls, screens = [], screwHeads = [], ...face }: GearFace, widthMm: number): GearFace {
  const opposite = <Part extends { xMm: number }>(part: Part) => ({ ...part, xMm: widthMm - part.xMm });
  return {
    ...face,
    ports: ports.map(opposite),
    controls: controls.map(control => {
      const { axis, angleDeg = 0, ...rest } = opposite(control);
      const angle = axis === 'horizontal' ? -90 : -angleDeg;
      return angle ? { ...rest, angleDeg: angle } : rest;
    }),
    screens: screens.map(screen => ({ ...screen, x: widthMm - screen.x - screen.width })),
    screwHeads: screwHeads.map(head => ({ ...head, x: widthMm - head.x })),
  };
}

/** A side as the panel of a module, which is how everything that draws, builds and finds panels takes it. */
export function gearFace(gear: Gear, side: GearSide): Definition {
  const {
    ports,
    controls,
    screens = [],
    screwHeads = [],
    finish,
  } = side === 'raised' ? mirrored(gear.back, gear.body.widthMm) : gear[side]!;
  return {
    id: `${gear.id}.${side}`,
    manufacturer: gear.manufacturer,
    model: gear.model,
    variant: '',
    hp: gear.body.widthMm / HP_MM,
    panelHeightMm:
      side === 'top'
        ? topDepthMm(gear.body)
        : side === 'front'
          ? (gear.body.frontHeightMm ?? gear.body.heightMm)
          : gear.body.heightMm,
    finish,
    ports,
    controls,
    screens,
    screwHeads,
    // It is held by nothing one sees; a module would get the screws of its width.
    screws: [],
    sources: gear.sources,
  };
}
