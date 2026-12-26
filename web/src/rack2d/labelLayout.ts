export type LabelAnchor = { label: string; xMm: number; yMm: number; halfWidthMm: number; halfHeightMm: number };
export type PlacedLabel = { x: number; y: number; textAnchor: 'start' | 'middle' | 'end' };
type Box = { left: number; top: number; right: number; bottom: number };

export const ANCHOR_LABEL_FONT_MM = 4.2;
const ASCENT = 0.78;
const DESCENT = 0.24;
// The wider gap to other anchors keeps a label from reading as a neighbour's. All gaps shrink along with the font.
const OWN_GAP = 1 / ANCHOR_LABEL_FONT_MM;
const PEER_GAP = 1.7 / ANCHOR_LABEL_FONT_MM;
const LABEL_GAP = 0.9 / ANCHOR_LABEL_FONT_MM;

/** Upper estimate for the semibold UI face; labels are placed before any text is rendered. */
export function labelWidthMm(label: string, fontMm = ANCHOR_LABEL_FONT_MM) {
  let em = 0;
  for (const char of label)
    em += /[MW@%]/.test(char)
      ? 0.95
      : /[A-Z0-9+&#<>=~]/.test(char)
        ? 0.72
        : /[ilj.,:;'|!()[\] ]/.test(char)
          ? 0.36
          : /[mw→]/.test(char)
            ? 0.92
            : 0.62;
  return em * fontMm;
}

const overlaps = (a: Box, b: Box, gap: number) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

/**
 * Places upright labels beside their anchors, in panel coordinates as seen on screen.
 * The result matches `anchors` by index: a port and a control may share an ID.
 * A null entry has no clear space and relies on the hover callout.
 */
export function layoutAnchorLabels(
  anchors: readonly LabelAnchor[],
  width: number,
  height: number,
  fontMm = ANCHOR_LABEL_FONT_MM,
): (PlacedLabel | null)[] {
  const ascent = ASCENT * fontMm,
    descent = DESCENT * fontMm,
    ownGap = OWN_GAP * fontMm,
    peerGap = PEER_GAP * fontMm,
    labelGap = LABEL_GAP * fontMm;
  const glyphs = anchors.map(anchor => ({
    anchor,
    box: {
      left: anchor.xMm - anchor.halfWidthMm,
      right: anchor.xMm + anchor.halfWidthMm,
      top: anchor.yMm - anchor.halfHeightMm,
      bottom: anchor.yMm + anchor.halfHeightMm,
    },
  }));
  const candidates = anchors
    .map((anchor, index) => {
      const isOwn = (peer: LabelAnchor) => peer.xMm === anchor.xMm && peer.yMm === anchor.yMm;
      const own = anchors.filter(isOwn);
      const reachX = Math.max(...own.map(peer => peer.halfWidthMm)) + ownGap;
      const reachY = Math.max(...own.map(peer => peer.halfHeightMm)) + ownGap;
      const w = labelWidthMm(anchor.label, fontMm),
        { xMm: x, yMm: y } = anchor;
      const beside = y + (ascent - descent) / 2;
      const at = (left: number, baseline: number, textAnchor: PlacedLabel['textAnchor'], labelX: number) => ({
        placed: { x: labelX, y: baseline, textAnchor } satisfies PlacedLabel,
        box: { left, right: left + w, top: baseline - ascent, bottom: baseline + descent },
      });
      const options = [
        at(x + reachX, beside, 'start', x + reachX),
        at(x - w / 2, y + reachY + ascent, 'middle', x),
        at(x - w / 2, y - reachY - descent, 'middle', x),
        at(x - reachX - w, beside, 'end', x - reachX),
      ].filter(
        ({ box }) =>
          box.left >= 0.5 &&
          box.right <= width - 0.5 &&
          box.top >= 0.5 &&
          box.bottom <= height - 0.5 &&
          !glyphs.some(glyph => !isOwn(glyph.anchor) && overlaps(box, glyph.box, peerGap)),
      );
      return { index, options };
    })
    .filter(candidate => anchors[candidate.index].label.trim() && candidate.options.length > 0);

  const placed: (PlacedLabel | null)[] = anchors.map(() => null),
    taken: Box[] = [];
  candidates.sort((a, b) => a.options.length - b.options.length);
  for (const { index, options } of candidates) {
    const free = options.find(option => !taken.some(box => overlaps(option.box, box, labelGap)));
    if (!free) continue;
    taken.push(free.box);
    placed[index] = free.placed;
  }
  return placed;
}
