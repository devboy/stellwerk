import { useEffect, useMemo, useState } from 'react';
import { emphasise, REST_MS, type PointedAt } from '../views/cableEmphasis';
import { jackOf, moduleOf, type HandFull, type RackTarget } from '../views/rackGesture';
import type { SceneProps } from '../views/scene';
import { stageLight } from '../views/stageLight';
import type { flatStage } from './focusStage';

const NONE: ReadonlySet<string> = new Set();

const pointedAt = (target: RackTarget): PointedAt => {
  if (target.on === 'cable' || target.on === 'plug') return { cableId: target.cableId };
  const jack = jackOf(target),
    instanceId = moduleOf(target);
  return jack ? { jack } : instanceId ? { instanceId } : null;
};

/** What the pointer has rested on for a moment. */
function useRestedOn(target: RackTarget): PointedAt {
  const [rested, setRested] = useState<PointedAt>(null),
    key = JSON.stringify(pointedAt(target));
  useEffect(() => {
    const timer = window.setTimeout(() => setRested(JSON.parse(key) as PointedAt), REST_MS);
    return () => window.clearTimeout(timer);
  }, [key]);
  return rested;
}

/** Which cables stand out and how the rack is lit, for what is pointed at, held and shown. */
export function useShownCables(
  props: SceneProps,
  target: RackTarget,
  hand: HandFull,
  focusStage: ReturnType<typeof flatStage> | null,
) {
  const { project, focusedId, cableInHand, modulesInHand, presentation } = props;
  const rested = useRestedOn(target);
  const aimed = hand === 'cable' ? moduleOf(target) : null;
  const stage = useMemo(
    () => stageLight({ project, focusedId, cableInHand, modulesInHand, lit: props.lit }, aimed),
    [project, focusedId, cableInHand, modulesInHand, props.lit, aimed],
  );
  const cables = useMemo(() => {
    // On the stage only the cables between what stands there are to be seen.
    if (focusStage)
      return {
        lit:
          hand === 'cable'
            ? NONE
            : props.highlightedCables && [...focusStage.cableIds].some(id => !props.highlightedCables!.has(id))
              ? props.highlightedCables
              : null,
        shown: focusStage.cableIds,
      };
    const emphasis = emphasise(project, props.highlightedCables, hand === 'empty' ? rested : null, presentation.cables);
    // While something else is shown, cables that have nothing to do with it sink into the dark with the rack.
    return emphasis.lit || !props.lit || hand !== 'empty'
      ? emphasis
      : { ...emphasis, lit: new Set(props.marks.flatMap(mark => ('cableId' in mark ? [mark.cableId] : []))) };
  }, [project, props.highlightedCables, props.lit, props.marks, hand, rested, focusStage, presentation.cables]);
  return { stage, cables };
}
