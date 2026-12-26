/** The parts of the picture that something lies over, in pixels from each edge. */
export type Covered = { left: number; right: number; top: number; bottom: number };

const COVERS = '.k-sheet--side, .k-sheet--beside, [data-covers]';

/** Calls `changed` whenever something that covers the picture comes or goes. Returns how to stop. */
export function watchCovering(changed: () => void): () => void {
  const covers = (node: Node) => node instanceof Element && (node.matches(COVERS) || !!node.querySelector(COVERS));
  const observer = new MutationObserver(records => {
    if (records.some(({ addedNodes, removedNodes }) => [...addedNodes, ...removedNodes].some(covers))) changed();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** Measures side sheets and everything marked with `data-covers="left"`, `"right"`, `"top"` or `"bottom"`. */
export function coveredEdges(picture: Element): Covered {
  const box = picture.getBoundingClientRect(),
    covered: Covered = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const element of document.querySelectorAll<HTMLElement>(COVERS)) {
    const over = element.getBoundingClientRect(),
      edge = element.dataset.covers ?? (element.matches('.k-sheet--beside') ? 'left' : 'right');
    if (!over.width || !over.height) continue;
    // What stands beside the rack keeps the same distance from the left edge as the rack from the right one.
    if (element.matches('.k-sheet--beside')) covered.right = Math.max(covered.right, over.left - box.left);
    if (edge === 'left') covered.left = Math.max(covered.left, over.right - box.left);
    else if (edge === 'top') covered.top = Math.max(covered.top, over.bottom - box.top);
    else if (edge === 'bottom') covered.bottom = Math.max(covered.bottom, box.bottom - over.top);
    else covered.right = Math.max(covered.right, box.right - over.left);
  }
  // On a small window something always has to stay in sight.
  const across = Math.min(1, (box.width * 0.6) / Math.max(1, covered.left + covered.right));
  return {
    left: covered.left * across,
    right: covered.right * across,
    top: Math.min(covered.top, box.height * 0.2),
    bottom: Math.min(covered.bottom, box.height * 0.6),
  };
}
