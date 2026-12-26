import type { Control } from '../generated/contracts';
import { isIndependentPhysicalControl } from './physicalControlBinding.ts';

export type ConcentricControlRing = {
  controlId: string;
  centerXmm: number;
  centerYmm: number;
  innerRadiusMm: number;
  outerRadiusMm: number;
  hitInnerRadiusMm: number;
  hitOuterRadiusMm: number;
};

/** Returns measured co-centered rotary areas, iterated outer-first per center for deterministic drawing. */
export function concentricControlRings(controls: readonly Control[]): Map<string, ConcentricControlRing> {
  const controlsAtCenter = new Map<string, Control[]>();
  for (const control of controls) {
    if (!isIndependentPhysicalControl(control) || (control.kind !== 'knob' && control.kind !== 'encoder')) continue;
    const key = `${control.xMm}:${control.yMm}`;
    const group = controlsAtCenter.get(key);
    if (group) group.push(control);
    else controlsAtCenter.set(key, [control]);
  }

  const rings = new Map<string, ConcentricControlRing>();
  for (const controlsAtSharedCenter of controlsAtCenter.values()) {
    if (
      controlsAtSharedCenter.length < 2 ||
      controlsAtSharedCenter.some(control => !Number.isFinite(control.diameterMm) || control.diameterMm! <= 0)
    )
      continue;
    controlsAtSharedCenter.sort((a, b) => a.diameterMm! - b.diameterMm!);
    if (
      controlsAtSharedCenter.some(
        (control, index) => index > 0 && control.diameterMm === controlsAtSharedCenter[index - 1].diameterMm,
      )
    )
      continue;

    const outerRadii = controlsAtSharedCenter.map(control => control.diameterMm! / 2);
    for (let index = controlsAtSharedCenter.length - 1; index >= 0; index--) {
      const control = controlsAtSharedCenter[index];
      rings.set(control.id, {
        controlId: control.id,
        centerXmm: control.xMm,
        centerYmm: control.yMm,
        innerRadiusMm: index === 0 ? 0 : outerRadii[index - 1],
        outerRadiusMm: outerRadii[index],
        hitInnerRadiusMm: index === 0 ? 0 : outerRadii[index - 1],
        hitOuterRadiusMm: outerRadii[index],
      });
    }
  }
  return rings;
}
