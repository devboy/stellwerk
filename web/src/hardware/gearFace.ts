import {
  HP_MM,
  type Control,
  type Definition,
  type Gear,
  type GearBody,
  type GearFace,
  type Port,
} from '../generated/contracts.ts';

/** A side of the case, left and right as seen from the front. */
export type CaseSide = 'back' | 'top' | 'front' | 'left' | 'right';
/**
 * What is drawn of a device: the sides that carry something, each as someone looking at it sees it, and the back folded up
 * for someone in front of it. That one has every jack straight above its real place, which is the back in a mirror with
 * its words the right way round.
 */
export type GearSide = CaseSide | 'raised';
export const caseSides = (gear: Gear): CaseSide[] => [
  'back',
  'top',
  ...(['front', 'left', 'right'] as const).filter(side => gear[side]),
];
export const gearSides = (gear: Gear): GearSide[] => [...caseSides(gear), 'raised'];

/** All that can be plugged into or turned, wherever it is on the device. */
export const gearPorts = (gear: Gear): readonly Port[] => caseSides(gear).flatMap(side => gear[side]!.ports);
export const gearControls = (gear: Gear): readonly Control[] => caseSides(gear).flatMap(side => gear[side]!.controls);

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

function sizeOf(side: GearSide, body: GearBody): { width: number; height: number } {
  const { widthMm: width, depthMm, heightMm: height, frontHeightMm = height } = body;
  if (side === 'top') return { width, height: topDepthMm(body) };
  if (side === 'front') return { width, height: frontHeightMm };
  return { width: side === 'left' || side === 'right' ? depthMm : width, height };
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
  const { width, height } = sizeOf(side, gear.body);
  return {
    id: `${gear.id}.${side}`,
    manufacturer: gear.manufacturer,
    model: gear.model,
    variant: '',
    hp: width / HP_MM,
    panelHeightMm: height,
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
