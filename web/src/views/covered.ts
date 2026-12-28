/**
 * What of the app lies over the picture. An overlay says so itself:
 *
 * - `data-covers="left"`, `"right"`, `"top"` or `"bottom"` names the edge it takes; side sheets need no word.
 * - `data-home` beside it: only the view at home keeps clear of it, and it never moves the camera by itself.
 * - `data-passing` beside it: views make room when it comes, and stay where they are when it goes.
 * - `data-corner` stands for a thing in a lower corner, which a card there keeps clear of.
 */

/** The parts of the picture that something lies over, in pixels from each edge. */
export type Covered = { left: number; right: number; top: number; bottom: number };

const COVERS = '.k-sheet--side, .k-sheet--beside, [data-covers]';
/** What stays beside the rack, so that the views make room for it. The bars at the top and the lists to pick from don't count. */
const LASTING = '.k-sheet--side, .k-sheet--beside, [data-covers]:not([data-covers="top"], [data-home], .search-column)';

/** Calls `changed` whenever something that stays beside the rack comes, or goes for good. Returns how to stop. */
export function watchCovering(changed: () => void): () => void {
  const covers = (node: Node, what: string) =>
    node instanceof Element && (node.matches(what) || !!node.querySelector(what));
  const observer = new MutationObserver(records => {
    const moves = records.some(
      ({ addedNodes, removedNodes }) =>
        [...addedNodes].some(node => covers(node, LASTING)) ||
        [...removedNodes].some(node => covers(node, LASTING) && !covers(node, '[data-passing]')),
    );
    if (moves) changed();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** Calls `look` now and whenever what lies over the picture may have changed. Returns how to stop. */
export function followCovered(look: () => void, ...sized: Element[]): () => void {
  look();
  // What covers the picture comes and goes, and changes with the window.
  const changes = new MutationObserver(look),
    sizes = new ResizeObserver(look);
  changes.observe(document.body, { childList: true, subtree: true });
  for (const element of sized) sizes.observe(element);
  return () => {
    changes.disconnect();
    sizes.disconnect();
  };
}

/** Where it comes to rest: a sheet that is still sliding in counts as if it had arrived. */
function atRest(element: Element): DOMRect {
  const box = element.getBoundingClientRect();
  if (!element.matches('.k-sheet')) return box;
  const { m41, m42 } = new DOMMatrixReadOnly(getComputedStyle(element).transform);
  return new DOMRect(box.x - m41, box.y - m42, box.width, box.height);
}

/** Measures what lies over the picture, for the view at home with what only that one keeps clear of. */
export function coveredEdges(picture: Element, home = false): Covered {
  const box = picture.getBoundingClientRect(),
    covered: Covered = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const element of document.querySelectorAll<HTMLElement>(COVERS)) {
    if (!home && element.dataset.home !== undefined) continue;
    const over = atRest(element),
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

/** Everything that stands along an edge of the picture: the bars and what is in the corners. */
export const edgeThings = (): DOMRect[] => [...document.querySelectorAll('[data-covers], [data-corner]')].map(atRest);

/** Where the things in the corners stand. */
export const cornerThings = (): DOMRect[] => [...document.querySelectorAll('[data-corner]')].map(atRest);
