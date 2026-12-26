import { HP_MM } from '../generated/contracts.ts';
import { boundsOnScreen, type Bounds, type Camera, type Point, type Size } from './camera.ts';
import { CASE_WALL_MM, TITLE_STRIP_MM, type RackLayout, type RowLayout } from './rackLayout.ts';

/** What the names need to know about a module. */
export type NamedModule = { id: string; names: readonly string[]; status?: string; bounds: Bounds; onDesk: boolean };
export type Measure = (text: string, fontPx: number) => number;

/** `pinned` names left their own place, so they need a backing to be read over the panels. */
export type Title = {
  id: string;
  text: string;
  note?: string;
  x: number;
  y: number;
  fontPx: number;
  align: 'center' | 'left';
  pinned: boolean;
};
export type RowTag = { name: string; usage: string[]; x: number; y: number; upright: boolean };
export type GapTag = { text: string; x: number; y: number };
export type RulerTick = { x: number; major: boolean; label?: string; align: 'center' | 'right' };
export type Ruler = { x: number; y: number; width: number; ticks: RulerTick[] };
export type Annotations = {
  titles: Title[];
  hovered: Title | null;
  desk: GapTag | null;
  rows: RowTag[];
  gaps: GapTag[];
  ruler: Ruler | null;
};

export const RULER_PX = 20;
export const ROW_BAND_PX = 22;
/** Beside the case, row names stand horizontally in a gutter of this width. */
export const ROW_GUTTER_PX = 92;
const TITLE_FONT_PX = { min: 9, max: 13 };
const TITLE_MARGIN_PX = 4;
/** Narrow modules get their name in this size if it does not fit in the usual one. */
const SMALL_TITLE = { fontPx: 9, marginPx: 1.5 };
const PIN_ROOM_PX = 46;
const LABEL_SPACING_PX = 34;
const TICK_SPACING_PX = 5;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function titleFont(scale: number) {
  const px = TITLE_STRIP_MM * scale * 0.72;
  return px < TITLE_FONT_PX.min ? null : Math.min(TITLE_FONT_PX.max, px);
}

/** The visible part of a stretch, or null if it is off the canvas. */
function visible(start: number, length: number, room: number): [number, number] | null {
  const from = Math.max(0, start),
    to = Math.min(room, start + length);
  return to > from ? [from, to] : null;
}

/** A module's names from the fullest to the shortest that is still a name. Never a cut-off one. */
export function moduleNames(model: string): string[] {
  const short = model
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s+[-–]\s+.*$/, '')
    .trim();
  return short && short !== model ? [model, short] : [model];
}

function titleOf(
  module: NamedModule,
  camera: Camera,
  view: Size,
  measure: Measure,
  forced: boolean,
  top: number,
): Title | null {
  const shown = boundsOnScreen(camera, module.bounds);
  const across = visible(shown.x, shown.width, view.width),
    down = visible(shown.y - TITLE_STRIP_MM * camera.scale, shown.height + TITLE_STRIP_MM * camera.scale, view.height);
  if (!across || !down) return null;
  const natural = titleFont(camera.scale);
  const fontPx = natural ?? (forced ? TITLE_FONT_PX.min + 2 : null);
  if (fontPx === null) return null;
  const beside = shown.y - TITLE_MARGIN_PX - fontPx / 2,
    pinnedAt = top + 6 + fontPx / 2;
  const pinned = beside < pinnedAt;
  if (pinned && !forced && shown.y + shown.height < top + PIN_ROOM_PX) return null;
  const y = pinned ? pinnedAt : beside;
  if (module.onDesk)
    return {
      id: module.id,
      text: module.names[0],
      note: module.status,
      x: Math.max(across[0], ROW_BAND_PX + 6),
      y,
      fontPx,
      align: 'left',
      pinned,
    };
  const room = across[1] - across[0];
  const fits = (px: number, marginPx: number) => module.names.find(name => measure(name, px) <= room - marginPx * 2);
  const usual = fits(fontPx, TITLE_MARGIN_PX),
    small = usual || forced ? undefined : fits(SMALL_TITLE.fontPx, SMALL_TITLE.marginPx);
  if (small)
    return {
      id: module.id,
      text: small,
      x: (across[0] + across[1]) / 2,
      y,
      fontPx: SMALL_TITLE.fontPx,
      align: 'center',
      pinned,
    };
  if (!usual && !forced) return null;
  const text = forced ? module.names[0] : usual!,
    half = measure(text, fontPx) / 2 + 8;
  const centre = (across[0] + across[1]) / 2;
  return {
    id: module.id,
    text,
    x: forced ? clamp(centre, half, Math.max(half, view.width - half)) : centre,
    y,
    fontPx,
    align: 'center',
    pinned,
  };
}

function rulerOf(layout: RackLayout, camera: Camera, view: Size, top: number): Ruler | null {
  const shown = boundsOnScreen(camera, layout.caseBounds);
  const across = visible(shown.x, shown.width, view.width);
  if (!across || !visible(shown.y - RULER_PX, shown.height + RULER_PX, view.height)) return null;
  const y = clamp(top - RULER_PX, shown.y - RULER_PX, shown.y + shown.height - RULER_PX);
  const capacity = Math.max(0, ...layout.rows.map(row => row.row.capacityHp)),
    hpPx = HP_MM * camera.scale;
  const steps = [1, 2, 6, 12, 24, 48, 96];
  const labelStep = steps.find(step => step * hpPx >= LABEL_SPACING_PX) ?? 192;
  const tickStep = steps.find(step => step * hpPx >= TICK_SPACING_PX) ?? labelStep;
  const ticks: RulerTick[] = [];
  const first = Math.max(0, Math.floor((across[0] - camera.x) / hpPx / tickStep) * tickStep);
  for (let hp = first; hp < capacity; hp += tickStep) {
    const x = camera.x + hp * hpPx;
    if (x > across[1]) break;
    const major = hp % labelStep === 0;
    const crowded = (capacity - hp) * hpPx < LABEL_SPACING_PX * 1.5;
    ticks.push({ x, major, label: major && !crowded ? String(hp) : undefined, align: 'center' });
  }
  const end = camera.x + capacity * hpPx;
  if (end <= view.width + 1) ticks.push({ x: end, major: true, label: `${capacity} HP`, align: 'right' });
  return { x: across[0], y, width: across[1] - across[0], ticks };
}

function rowTag(row: RowLayout, layout: RackLayout, camera: Camera, view: Size, open: number): RowTag | null {
  const shown = boundsOnScreen(camera, row.bounds),
    down = visible(shown.y, shown.height, view.height);
  if (!down || shown.x + shown.width < 0) return null;
  const caseLeft = camera.x + layout.caseBounds.x * camera.scale;
  const upright = caseLeft < ROW_GUTTER_PX;
  const top = Math.max(down[0], open),
    y = (top + down[1]) / 2;
  if (down[1] - top < (upright ? 60 : 40)) return null;
  return {
    name: row.name,
    usage: [`${row.usedHp} used`, `${row.freeHp} free`],
    x: upright ? Math.max(0, caseLeft - ROW_BAND_PX) : caseLeft - 12,
    y,
    upright,
  };
}

function deskTag(
  { deskBounds, deskItems, things }: RackLayout,
  camera: Camera,
  view: Size,
  top: number,
): GapTag | null {
  // Among other things the empty strip is not drawn.
  if (things && !deskItems.length) return null;
  const shown = boundsOnScreen(camera, deskBounds),
    y = shown.y - RULER_PX / 2;
  return visible(shown.x, shown.width, view.width) && y > top - RULER_PX && y < view.height
    ? { text: 'Desk', x: shown.x + 2, y }
    : null;
}

function gapTags(row: RowLayout, camera: Camera, measure: Measure): GapTag[] {
  return row.gaps.flatMap(gap => {
    const text = `${gap.hp} HP free`,
      width = gap.hp * HP_MM * camera.scale;
    if (width < measure(text, 11) + 10) return [];
    return [
      {
        text,
        x: camera.x + gap.xHp * HP_MM * camera.scale + width / 2,
        y: camera.y + (row.bounds.y + row.bounds.height / 2) * camera.scale,
      },
    ];
  });
}

/** Everything written around the rack, in screen pixels: it keeps its size while the rack is zoomed. */
export function annotate({
  layout,
  modules,
  camera,
  view,
  measure,
  hoveredId,
  rulers,
  moving = false,
  top = RULER_PX,
}: {
  layout: RackLayout;
  modules: readonly NamedModule[];
  camera: Camera;
  view: Size;
  measure: Measure;
  hoveredId: string | null;
  rulers: boolean;
  /** Free space is about to change. */ moving?: boolean;
  /** Nothing written stays at the edge above this line; the ruler ends there at the highest. */ top?: number;
}): Annotations {
  const titles: Title[] = [];
  let hovered: Title | null = null;
  for (const module of modules) {
    const title = titleOf(module, camera, view, measure, false, top);
    if (title) titles.push(title);
    if (module.id === hoveredId && title?.text !== module.names[0])
      hovered = titleOf(module, camera, view, measure, true, top);
  }
  return {
    titles: hovered ? titles.filter(title => title.id !== hovered.id) : titles,
    hovered,
    desk: deskTag(layout, camera, view, top),
    rows: layout.rows.flatMap(row => rowTag(row, layout, camera, view, top) ?? []),
    gaps: moving ? [] : layout.rows.flatMap(row => gapTags(row, camera, measure)),
    ruler: rulers ? rulerOf(layout, camera, view, top) : null,
  };
}

/** The strip above a panel that carries its name and belongs to it for the pointer. */
export function titleStrip(bounds: Bounds): Bounds & Point {
  return {
    x: 0,
    y: -TITLE_STRIP_MM + CASE_WALL_MM / 4,
    width: bounds.width,
    height: TITLE_STRIP_MM - CASE_WALL_MM / 4,
  };
}
