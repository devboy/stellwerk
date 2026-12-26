import type { Definition, Instance } from '../generated/contracts.ts';
import { describePanelHardware, PANEL_FRONT_Z } from './hardwareParts.ts';
import type { PanelFinish } from './paintFinish.ts';
import type { Shape } from './hardwareShapes.ts';

/** Hardware that meets the panel in a circle. Slots and keys lie flat in it. */
const ROUND: ReadonlySet<Shape> = new Set([
  'nut',
  'smoothNut',
  'hexNut',
  'jackCollar',
  'hoop',
  'screw',
  'collar',
  'button',
  'toggleNut',
  'knob',
  'knobSmooth',
  'knobFluted',
  'knobScalloped',
  'knobNotched',
  'knobKeyed',
  'knobLobed',
  'knobFaceted',
  // The foot under a knob.
  'capInsert',
]);
/** As it is before anyone has turned or pulled anything; settings move no footprint. */
const UNTOUCHED = { values: {} } as unknown as Instance;

/** `standing` adds the shade of every part that stands on the panel, for pictures that show none of the hardware themselves. */
export function panelFinish(definition: Definition, standing: boolean): PanelFinish {
  const shades = new Map<string, PanelFinish['shades'][number]>();
  if (standing)
    for (const {
      shape,
      position: [x, y, z],
      scale: [width, height],
    } of describePanelHardware(definition, UNTOUCHED).parts) {
      if (!ROUND.has(shape.split('/')[0] as Shape) || width !== height || z !== PANEL_FRONT_Z) continue;
      const key = `${x}:${y}`;
      // Parts stacked on one spot cast one shade, that of the widest.
      if (width / 2 > (shades.get(key)?.radius ?? 0)) shades.set(key, { x, y: -y, radius: width / 2 });
    }
  return { shades: [...shades.values()], glows: definition.screens ?? [] };
}
