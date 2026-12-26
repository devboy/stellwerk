import { HP_MM, type Definition, type Instance } from '../generated/contracts.ts';

/** Where a point of the panel is once the module is turned as it is. */
export function panelPoint(
  instance: Instance,
  definition: Definition,
  point: { xMm: number; yMm: number },
): { xMm: number; yMm: number } {
  return instance.rotationDeg === 180
    ? { xMm: definition.hp * HP_MM - point.xMm, yMm: definition.panelHeightMm - point.yMm }
    : point;
}
