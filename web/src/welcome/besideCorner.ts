/** Where a card that is centred low in the page stands beside a thing in the lower left corner. */
export type Upright = { top: number; bottom: number };

export type Meeting = {
  page: number;
  /** The card as wide as it would be alone. */ card: Upright & { width: number };
  corner: Upright & { right: number };
  gap: number;
  /** Narrower than this the card can't be read. */ narrowest: number;
};

/** `beside` with the width to take, if it has to be narrower; `alone` where there is no room for both. */
export function besideCorner({ page, card, corner, gap, narrowest }: Meeting): { width?: number; alone: boolean } {
  const meet =
    (page - card.width) / 2 < corner.right + gap && card.bottom > corner.top - gap && card.top < corner.bottom + gap;
  if (!meet) return { alone: false };
  const width = page - 2 * (corner.right + gap);
  return width >= narrowest ? { width, alone: false } : { alone: true };
}
