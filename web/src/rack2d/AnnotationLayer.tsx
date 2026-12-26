import { useLayoutEffect, useMemo, useRef, type RefObject, useEffect, useState } from 'react';
import type { ScreenBox } from '../overlays/placement';
import { FONT, INK, withFont } from '../design/canvas';
import type { Project } from '../generated/contracts';
import { interfaceScale, onInterfaceScale } from '../design/scale';
import { indexProject } from '../model/projectIndex';
import {
  annotate,
  moduleNames,
  RULER_PX,
  ROW_BAND_PX,
  type Annotations,
  type Measure,
  type NamedModule,
  type Title,
} from './annotations';
import type { Bounds, Camera } from './camera';
import type { CameraStore } from './cameraStore';
import { openBelow } from './cameraFraming';
import type { RackLayout } from './rackLayout';

const font = (px: number, weight = 600) => `${weight} ${px}px ${FONT}`;

/** The interface font sets large type tighter, so widths are taken near the size they are used at. */
const MEASURED_PX = 12;

function createMeasure(context: CanvasRenderingContext2D): Measure {
  const emWidths = new Map<string, number>();
  return (text, fontPx) => {
    let em = emWidths.get(text);
    if (em === undefined) {
      context.font = font(MEASURED_PX);
      emWidths.set(text, (em = context.measureText(text).width / MEASURED_PX));
    }
    return em * fontPx;
  };
}

/** Where a name is written, with the backing it has when it stands out. */
function placeOfTitle({ text, note, x, y, fontPx, align }: Title, measure: Measure) {
  const width = measure(text, fontPx),
    left = align === 'center' ? x - width / 2 : x;
  return {
    left,
    width,
    box: {
      left: left - 6,
      top: y - fontPx / 2 - 4,
      right: left + width + (note ? measure(` · ${note}`, fontPx) : 0) + 6,
      bottom: y + fontPx / 2 + 4,
    },
  };
}

function drawTitle(context: CanvasRenderingContext2D, title: Title, measure: Measure, backed: boolean) {
  const { text, note, y, fontPx } = title,
    { left, width, box } = placeOfTitle(title, measure);
  if (backed) {
    context.fillStyle = INK.backing;
    context.beginPath();
    context.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, 4);
    context.fill();
  }
  context.textAlign = 'left';
  context.font = font(fontPx);
  context.fillStyle = INK.strong;
  context.fillText(text, left, y);
  if (note) {
    context.fillStyle = INK.soft;
    context.fillText(` · ${note}`, left + width, y);
  }
}

function paint(
  context: CanvasRenderingContext2D,
  { titles, hovered, desk, rows, gaps, ruler }: Annotations,
  measure: Measure,
) {
  context.textBaseline = 'middle';
  context.textAlign = 'center';
  context.font = font(11, 500);
  context.fillStyle = INK.faint;
  for (const gap of gaps) context.fillText(gap.text, gap.x, gap.y);
  if (desk) {
    context.textAlign = 'left';
    context.font = font(12, 650);
    context.fillStyle = INK.strong;
    context.fillText(desk.text, desk.x, desk.y);
  }
  for (const title of titles) drawTitle(context, title, measure, title.pinned);

  for (const row of rows) {
    if (!row.upright) {
      context.textAlign = 'right';
      context.font = font(12, 650);
      context.fillStyle = INK.strong;
      context.fillText(row.name, row.x, row.y - 15);
      context.font = font(11, 500);
      context.fillStyle = INK.soft;
      row.usage.forEach((line, index) => context.fillText(line, row.x, row.y + 1 + index * 15));
      continue;
    }
    const text = `${row.name}  ·  ${row.usage[1]}`,
      length = measure(text, 11) + 16;
    context.save();
    context.translate(row.x + ROW_BAND_PX / 2, row.y);
    context.rotate(-Math.PI / 2);
    context.fillStyle = INK.band;
    context.beginPath();
    context.roundRect(-length / 2, -ROW_BAND_PX / 2, length, ROW_BAND_PX, 4);
    context.fill();
    context.textAlign = 'center';
    context.font = font(11);
    context.fillStyle = INK.strong;
    context.fillText(text, 0, 0);
    context.restore();
  }

  if (ruler) {
    context.fillStyle = INK.band;
    context.fillRect(ruler.x, ruler.y, ruler.width, RULER_PX);
    context.fillStyle = INK.line;
    context.fillRect(ruler.x, ruler.y + RULER_PX - 1, ruler.width, 1);
    context.font = font(10, 600);
    for (const tick of ruler.ticks) {
      const height = tick.major ? 6 : 3;
      context.fillStyle = tick.major ? INK.soft : INK.line;
      context.fillRect(Math.round(tick.x) - 0.5, ruler.y + RULER_PX - height, 1, height);
      if (!tick.label) continue;
      context.textAlign = tick.align;
      context.fillStyle = INK.soft;
      context.fillText(tick.label, tick.x, ruler.y + 8);
    }
  }
  if (hovered) drawTitle(context, hovered, measure, true);
}

function namedModules(project: Project, layout: RackLayout, places: ReadonlyMap<string, Bounds>): NamedModule[] {
  const { instances, definitionOf } = indexProject(project);
  return [...places].flatMap(([id, bounds]) => {
    const instance = instances.get(id)!,
      definition = definitionOf(id);
    if (!definition) return [];
    const onDesk = bounds.x >= layout.deskBounds.x;
    return [
      {
        id,
        names: moduleNames(definition.model),
        status: instance.status === 'planned' || instance.status === 'external' ? instance.status : undefined,
        bounds,
        onDesk,
      },
    ];
  });
}

type Props = {
  store: CameraStore;
  project: Project;
  layout: RackLayout;
  /** The modules where they are drawn right now, which a drag may have changed. */
  places: ReadonlyMap<string, Bounds>;
  hoveredId: string | null;
  selectedId: string | null;
  rulers: boolean;
  /** Told where the names of the hovered and the selected module are written, so that nothing else is put there. */
  titles: RefObject<readonly ScreenBox[]>;
};

/**
 * Names, HP ruler and free space, drawn at a constant size over the rack. A canvas, because all of it moves on every
 * frame of a zoom; screen readers get the same names from the modules themselves.
 */
export function AnnotationLayer({ store, project, layout, places, hoveredId, selectedId, rulers, titles }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Words measured before the font arrived are measured anew. */
  const [fontHere, setFontHere] = useState(false),
    measured = useRef<{ fontHere: boolean; measure: Measure } | null>(null);
  useEffect(() => {
    void withFont(() => setFontHere(true));
  }, []);
  const modules = useMemo(() => namedModules(project, layout, places), [project, layout, places]);
  useLayoutEffect(() => {
    const element = canvas.current!,
      context = element.getContext('2d')!;
    if (measured.current?.fontHere !== fontHere) measured.current = { fontHere, measure: createMeasure(context) };
    const { measure } = measured.current;
    const draw = (camera: Camera) => {
      const { view } = store.stage,
        ratio = window.devicePixelRatio,
        scale = interfaceScale();
      const width = Math.round(view.width * ratio),
        height = Math.round(view.height * ratio);
      if (element.width !== width || element.height !== height) {
        element.width = width;
        element.height = height;
      }
      // Names, ruler and gutter are laid out in the pixels of the design, on a picture that is smaller by as much as they grow.
      const shown = { width: view.width / scale, height: view.height / scale },
        from: Camera = { x: camera.x / scale, y: camera.y / scale, scale: camera.scale / scale };
      context.setTransform(ratio * scale, 0, 0, ratio * scale, 0, 0);
      context.clearRect(0, 0, shown.width, shown.height);
      const annotations = annotate({
        layout,
        modules,
        camera: from,
        view: shown,
        measure,
        hoveredId,
        rulers,
        moving: places !== layout.modules,
        top: openBelow(store.limits) / scale,
      });
      paint(context, annotations, measure);
      titles.current = [...annotations.titles, ...(annotations.hovered ? [annotations.hovered] : [])]
        .filter(({ id }) => id === hoveredId || id === selectedId)
        .map(title => {
          const { box } = placeOfTitle(title, measure);
          return { left: box.left * scale, top: box.top * scale, right: box.right * scale, bottom: box.bottom * scale };
        });
    };
    draw(store.camera);
    const stopFrames = store.onFrame(draw),
      stopScale = onInterfaceScale(() => draw(store.camera));
    return () => {
      stopFrames();
      stopScale();
      titles.current = [];
    };
  }, [store, layout, places, modules, hoveredId, selectedId, rulers, fontHere]);
  return <canvas ref={canvas} className="rack2d-annotations" aria-hidden="true" />;
}
