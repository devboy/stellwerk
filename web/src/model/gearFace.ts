import { HP_MM, type Definition, type Gear } from '../generated/contracts.ts';

export type GearSide = 'back' | 'top';

/** How deep the top is along its slope. */
const topMm = ({ depthMm, heightMm, frontHeightMm }: Gear['body']) =>
  frontHeightMm ? Math.hypot(depthMm, heightMm - frontHeightMm) : depthMm;

/** A side of a device as the panel of a module, which is how everything that knows panels takes it. As in Go. */
export function gearFace(gear: Gear, side: GearSide): Definition {
  const face = gear[side];
  return {
    id: `${gear.id}.${side}`,
    manufacturer: gear.manufacturer,
    model: gear.model,
    variant: '',
    hp: gear.body.widthMm / HP_MM,
    panelHeightMm: side === 'top' ? topMm(gear.body) : gear.body.heightMm,
    finish: face.finish,
    ports: face.ports,
    controls: face.controls,
    screens: face.screens ?? [],
    screwHeads: face.screwHeads,
    screws: [],
    sources: gear.sources,
  };
}
