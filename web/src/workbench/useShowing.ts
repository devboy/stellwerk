import { useRef, useState } from 'react';
import type { StageLight } from '../design/scene';
import type { Project } from '../generated/contracts';
import type { CameraRequest, FoundModules } from '../views/scene';
import type { CasePreview, Wanted } from './api';
import type { Shown } from '../model/marks';

/**
 * What the views draw besides, or instead of, the open project: another state of it or a case being made, what is lit,
 * found or pointed at, and where the camera is sent. None of it is saved.
 */
export function useShowing() {
  const [shown, show] = useState<Shown | null>(null);
  const [casing, reshape] = useState<CasePreview | null>(null);
  const [asked, light] = useState<StageLight | null>(null);
  const [found, setFound] = useState<FoundModules | null>(null);
  const [pointedCables, showCables] = useState<ReadonlySet<string> | null>(null);
  const [wantedCaseHp, wantCaseHp] = useState<number | null>(null);
  const [cameraRequest, setCameraRequest] = useState<CameraRequest>(),
    serial = useRef(0);
  return {
    shown,
    show,
    casing,
    reshape,
    asked,
    light,
    found,
    pointedCables,
    showCables,
    cameraRequest,
    wantedCaseHp,
    wantCaseHp,
    camera: (request: Wanted) => setCameraRequest({ ...request, serial: ++serial.current } as CameraRequest),
    /** Lets what a search has found stand in front of the rack, and lights the chosen one in it. */
    showFound(next: FoundModules | null, project: Project | undefined) {
      setFound(next);
      // Only what is in the project can be lit in the rack. Going through the rest of a list leaves the light as it is.
      const own = new Set(project?.instances.map(({ id }) => id)),
        ids = next?.instances.flatMap(({ id }) => (own.has(id) ? [id] : [])) ?? [];
      const pointed = next?.instances[next.chosen]?.id,
        chosen = pointed !== undefined && own.has(pointed) ? pointed : null;
      light(last =>
        !next
          ? null
          : last?.look === 'search' && last.chosen === chosen && last.instanceIds.join() === ids.join()
            ? last
            : { look: 'search', instanceIds: ids, chosen },
      );
    },
    /** What was lit, found, pointed at or asked for from a sheet goes with it. */
    clear() {
      showCables(null);
      light(null);
      setFound(null);
      wantCaseHp(null);
    },
  };
}
