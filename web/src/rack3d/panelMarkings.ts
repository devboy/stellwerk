import * as THREE from 'three';
import { litAsOne } from './attention.ts';
import type { Definition } from '../generated/contracts.ts';
import { getBenchMarkingStyle, type BenchMarkingStyle } from './benchMarkings.ts';
import { panelSize } from './faceplates.ts';
import { BLANK_PANEL, blankFace, blankNames } from '../views/blankFace.ts';
import { getGodfatherStyle, type GodfatherStyle } from './godfatherStyle.ts';
import { fitPanelTexture, type TextureLimits } from './panelTexture.ts';
import { standard } from './surfaceMaterial.ts';

type Pen = {
  context: CanvasRenderingContext2D;
  line(
    from: readonly [number, number],
    to: readonly [number, number],
    color: string,
    alpha: number,
    widthMm: number,
  ): void;
  text(
    value: string,
    x: number,
    y: number,
    sizeMm: number,
    color: string,
    alpha: number,
    align?: CanvasTextAlign,
  ): void;
};

function createPen(context: CanvasRenderingContext2D, pxPerMm: number): Pen {
  context.textBaseline = 'alphabetic';
  return {
    context,
    line(from, to, color, alpha, widthMm) {
      context.globalAlpha = alpha;
      context.strokeStyle = color;
      context.lineWidth = Math.max(widthMm * pxPerMm, 1);
      context.beginPath();
      context.moveTo(from[0] * pxPerMm, from[1] * pxPerMm);
      context.lineTo(to[0] * pxPerMm, to[1] * pxPerMm);
      context.stroke();
    },
    text(value, x, y, sizeMm, color, alpha, align = 'left') {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.textAlign = align;
      context.font = `700 ${sizeMm * pxPerMm}px Arial, Helvetica, sans-serif`;
      context.fillText(value, x * pxPerMm, y * pxPerMm);
    },
  };
}

function drawGodfather({ line, text }: Pen, style: GodfatherStyle) {
  const bands = [
    [18, 31],
    [44, 58],
    [72, 87],
    [101, 117],
  ] as const;
  bands.forEach(([top, bottom], index) => {
    const color = style.channelAccents[index]!;
    line([3.2, top + 0.8], [154.3, top + 0.8], color, 0.42, 0.34);
    line([3.2, bottom - 0.8], [154.3, bottom - 0.8], color, 0.42, 0.34);
    line([3.4, top + 1.4], [3.4, bottom - 1.4], color, 0.82, 1.05);
  });
  line([158.7, 19], [158.7, 116], style.inkColor, 0.34, 0.48);
  line([256.2, 14], [256.2, 121], style.inkColor, 0.48, 0.62);
  for (const mark of [...style.groupMarkings, ...style.fieldMarkings])
    text(mark.text, mark.xMm, mark.yMm, mark.sizeMm ?? 1.55, mark.color, 0.9);
  line([162, 21], [252.5, 21], style.channelAccents[1], 0.6, 0.62);
  line([259, 13], [301, 13], style.channelAccents[0], 0.6, 0.62);
}

function drawBench({ line, text }: Pen, style: BenchMarkingStyle) {
  for (const rule of style.rules) line([rule.x1, rule.y1], [rule.x2, rule.y2], rule.color, 0.48, 0.35);
  for (const mark of style.markings) text(mark.text, mark.xMm, mark.yMm, mark.sizeMm, mark.color, 0.94, mark.align);
}

/** The whole face of a module that is not there: grey, saying what is missing, with its jacks named. */
function drawBlank({ context, text }: Pen, definition: Definition, pxPerMm: number) {
  context.fillStyle = BLANK_PANEL.fill;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  const { upright, xMm, yMm, lines } = blankFace(definition);
  context.save();
  context.translate(xMm * pxPerMm, yMm * pxPerMm);
  if (upright) context.rotate(-Math.PI / 2);
  for (const line of lines) text(line.text, 0, line.offsetMm, line.sizeMm, BLANK_PANEL.words, 1, 'center');
  context.restore();
  for (const name of blankNames(definition, definition.ports))
    text(
      name.text,
      name.x,
      name.y,
      name.sizeMm,
      BLANK_PANEL.words,
      1,
      name.anchor === 'middle' ? 'center' : name.anchor === 'end' ? 'right' : 'left',
    );
}

const LETTERING_LIMITS: TextureLimits = { maxHeight: 2048, maxEdge: 2048, maxPixels: 4 * 1024 * 1024 };

/** From here on the photographic print is readable itself, and drawn lettering would only double it. */
const PRINT_LEGIBLE = 0.35;

export type PanelMarkingLibrary = {
  /** Schematic lettering for modules that define it; it gives way to the photographic print as that fades in. */
  material(definition: Definition, printOpacity: number): THREE.MeshStandardMaterial | null;
  dispose(): void;
};

export function createPanelMarkingLibrary(): PanelMarkingLibrary {
  const materials = new Map<string, THREE.MeshStandardMaterial | null>();
  const create = (definition: Definition): THREE.MeshStandardMaterial | null => {
    const godfather = getGodfatherStyle(definition);
    const bench = godfather ? undefined : getBenchMarkingStyle(definition);
    if (!godfather && !bench && !definition.standIn) return null;
    const size = panelSize(definition);
    const fit = fitPanelTexture(1, 1, size, LETTERING_LIMITS);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!fit || !context) return null;
    canvas.width = fit.canvasWidth;
    canvas.height = fit.canvasHeight;
    const pen = createPen(context, canvas.width / size.width);
    if (definition.standIn) drawBlank(pen, definition, canvas.width / size.width);
    else if (godfather) drawGodfather(pen, godfather);
    else drawBench(pen, bench!);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return litAsOne(standard({ map, transparent: true, depthWrite: false, roughness: 0.6 }));
  };
  return {
    material(definition, printOpacity) {
      const opacity = 1 - printOpacity / PRINT_LEGIBLE;
      if (opacity <= 0) return null;
      const key = JSON.stringify([
        definition.id,
        definition.hp,
        definition.panelHeightMm,
        definition.controls.map(control => [control.id, control.yMm]),
        definition.standIn && [definition.model, definition.manufacturer, definition.ports],
      ]);
      let material = materials.get(key);
      if (material === undefined) {
        material = create(definition);
        materials.set(key, material);
      }
      if (material) material.opacity = opacity;
      return material;
    },
    dispose() {
      materials.forEach(material => {
        material?.map?.dispose();
        material?.dispose();
      });
      materials.clear();
    },
  };
}
