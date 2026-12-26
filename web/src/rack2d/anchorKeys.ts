import type { KeyboardEvent } from 'react';
import type { RackTarget } from '../views/rackGesture';

/** Does what a click on the target would do. */
export type Activate = (target: RackTarget, shift?: boolean) => void;

/** Enter and Space act like a click, the arrows walk to the next jack or control on the same panel. */
export function handleAnchorKey(
  e: KeyboardEvent<SVGGElement>,
  target: Extract<RackTarget, { id: string }>,
  activate: Activate,
) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.stopPropagation();
    activate(target, e.shiftKey);
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  // With a knob chosen on the module in focus, or on a device, the arrows turn it.
  if (
    target.on === 'control' &&
    (e.currentTarget.closest('[data-focus]')?.querySelector('.rack2d-control.chosen') ||
      (e.currentTarget.classList.contains('chosen') && e.currentTarget.closest('[data-thing-id]')))
  )
    return;
  e.stopPropagation();
  const currentX = Number(e.currentTarget.getAttribute('data-anchor-x-mm'));
  const currentY = Number(e.currentTarget.getAttribute('data-anchor-y-mm'));
  const panel = e.currentTarget.closest('.rack2d-panel-instance');
  if (!panel) return;
  const anchors = Array.from(panel.querySelectorAll<SVGGElement>('.rack2d-port, .rack2d-control'));
  const candidates = anchors
    .map(node => {
      const x = Number(node.getAttribute('data-anchor-x-mm')) - currentX;
      const y = Number(node.getAttribute('data-anchor-y-mm')) - currentY;
      const forward = e.key === 'ArrowRight' ? x : e.key === 'ArrowLeft' ? -x : e.key === 'ArrowDown' ? y : -y;
      const perpendicular = e.key === 'ArrowRight' || e.key === 'ArrowLeft' ? Math.abs(y) : Math.abs(x);
      return { node, forward, score: Math.hypot(x, y) + perpendicular * 2 };
    })
    .filter(candidate => candidate.forward > 0)
    .sort((a, b) => a.score - b.score);
  if (candidates[0]) {
    e.preventDefault();
    candidates[0].node.focus();
    return;
  }
  if (target.on !== 'control' || e.currentTarget.getAttribute('data-concentric-control') !== 'true') return;
  const concentric = anchors.filter(
    node =>
      node.getAttribute('data-concentric-control') === 'true' &&
      Number(node.getAttribute('data-anchor-x-mm')) === currentX &&
      Number(node.getAttribute('data-anchor-y-mm')) === currentY,
  );
  const currentIndex = concentric.indexOf(e.currentTarget);
  if (concentric.length < 2 || currentIndex < 0) return;
  e.preventDefault();
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
  concentric[(currentIndex + step + concentric.length) % concentric.length].focus();
}
