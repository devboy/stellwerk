import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TIMES } from '../../design/motion';
import { photosReady } from '../../rack2d/photosReady';
import { flatViewNow } from '../../rack2d/useRackCamera';
import type { RackScene } from '../../rack3d/rackScene';

/** What is on the screen: the rack in the room, the flat plan, or the movement between them. While `changing`, the plan gets ready behind the rack. */
export type FoldPhase = 'rack' | 'folding' | 'changing' | 'plan';

/** The plan is shown without its photographs rather than later than this. */
const READY_WITHIN_MS = 600;

/**
 * Leads from one view to the other in one movement that can be turned round at any time. The flat view lies ready under
 * the scene while it moves and takes over once both show the same picture. Without `smooth` they change in one step, as
 * soon as the photographs of the plan are there. `covers` says whether the scene can stand in for that long.
 */
export function useFolding(
  wanted: 'rack' | 'plan',
  smooth: boolean,
  covers: boolean,
  scene: () => RackScene | null,
): FoldPhase {
  const [phase, setPhase] = useState<FoldPhase>(wanted),
    before = useRef(wanted);
  useLayoutEffect(() => {
    if (before.current === wanted) return;
    before.current = wanted;
    // An earlier movement may have left the scene folded out.
    if (!smooth && wanted === 'rack') scene()?.views.stand();
    // Without the movement one picture fades into the other, so both are there for that long.
    setPhase(smooth ? 'folding' : covers ? 'changing' : wanted);
  }, [wanted]);
  useEffect(() => {
    if (phase !== 'folding') return;
    const view = flatViewNow();
    if (!view || !scene()?.views.fold(wanted, view, setPhase)) setPhase(wanted);
  }, [phase, wanted]);
  useEffect(() => {
    if (phase !== 'changing') return;
    if (wanted === 'rack') {
      const timer = window.setTimeout(setPhase, TIMES.quick, 'rack');
      return () => window.clearTimeout(timer);
    }
    const latest = performance.now() + READY_WITHIN_MS;
    let request = requestAnimationFrame(function look(now) {
      if (photosReady() || now > latest) request = requestAnimationFrame(() => setPhase('plan'));
      else request = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(request);
  }, [phase, wanted]);
  return phase;
}
