import { useEffect, useMemo, useRef } from 'react';
import type { Feature, Workbench } from '../workbench/api';
import { Button, Sheet } from '../design';
import { useCompareSheet } from './ui/useCompareSheet';
import { useFactsSheet } from './ui/useFactsSheet';
import { useGuideSheet } from './ui/useGuideSheet';
import { useLinkedRack } from './ui/useLinkedRack';
import { LeftoverList, usePatchesSheet } from './ui/usePatchesSheet';
import { useVersionsSheet, VERSIONS } from './ui/useVersionsSheet';
import { isOwnRack } from './model/workspace';
import { AS_LOCKED } from './store/planningClient';
import { usePlanner } from './usePlanner';
import './planning.css';

/** Versions of the rack, saved patches, comparison, the guide at the real rack, and free space. */
export function usePlanning(workbench: Workbench): Feature {
  const { planner, problem, retry, restore } = usePlanner(workbench),
    { sheet, openSheet } = workbench;
  const guide = useGuideSheet(workbench, planner),
    compare = useCompareSheet(workbench, planner, guide.rebuild),
    versions = useVersionsSheet(workbench, planner, compare.compareWith),
    patches = usePatchesSheet(workbench, planner),
    facts = useFactsSheet(workbench),
    linked = useLinkedRack(workbench, planner);
  const unlock = useRef(() => {}),
    isLocked = planner?.locked ?? false,
    openName = planner?.open.name,
    allowsWhileLocked = planner?.allowsWhileLocked;
  unlock.current = () => void planner?.setLocked(false);
  const locked = useMemo(
    () =>
      isLocked && allowsWhileLocked
        ? {
            text: `The modules of ${openName} are locked in place`,
            allows: allowsWhileLocked,
            action: { label: 'Unlock', run: () => unlock.current() },
          }
        : null,
    [isLocked, openName, allowsWhileLocked],
  );
  const lookAtChange = useRef(() => {});
  lookAtChange.current = () => compare.compareWith(AS_LOCKED);
  const changedOutside = planner?.changedOutside ?? null;
  useEffect(() => {
    if (changedOutside)
      workbench.notify({
        text: `Another program changed the locked rack: ${changedOutside}`,
        tone: 'problem',
        action: { label: 'Look at it', run: () => lookAtChange.current() },
      });
  }, [changedOutside]);
  const isMissing = !planner && problem !== null;
  useEffect(() => {
    if (isMissing)
      workbench.notify({
        text: 'Versions and patches cannot be opened. The rack itself is fine.',
        tone: 'problem',
        action: { label: 'Look at it', run: () => openSheet(VERSIONS) },
      });
  }, [isMissing]);
  if (!planner) {
    // The rack works without any of this, so it only says so when asked.
    const text = problem ?? 'Versions and patches are still loading.';
    return {
      actions: [
        {
          id: 'planning.versions',
          title: 'Versions of the rack',
          group: 'Plan',
          keys: ['b', 'o', 'm', 't', 'i'],
          run: () => openSheet(VERSIONS),
        },
        ...facts.actions,
      ],
      layer:
        facts.sheet ??
        (sheet === VERSIONS && (
          <Sheet size="beside" title="Versions" onClose={() => openSheet(null)}>
            <p role="status">{text}</p>
            <p className="planning-actions">
              {problem && (
                <Button look="main" onClick={restore}>
                  Bring back the last good list
                </Button>
              )}
              <Button onClick={retry}>Try again</Button>
            </p>
          </Sheet>
        )),
    };
  }
  const { leftovers } = planner;
  return {
    actions: [guide, compare, versions, patches, facts].flatMap(part => part.actions),
    locked,
    patchName: planner.openPatch?.name,
    title: linked.title ?? {
      mark: isOwnRack(planner.open) ? undefined : 'Idea',
      text: planner.open.name,
      locked: planner.locked,
    },
    forPatch: patches.forPatch,
    layer: (
      <>
        {guide.sheet ?? compare.sheet ?? versions.sheet ?? patches.sheet ?? facts.sheet}
        {linked.card}
        {leftovers && !sheet && (
          <div className="planning-aside k-shade k-ui">
            <LeftoverList leftovers={leftovers} onClose={planner.forgetLeftovers} />
          </div>
        )}
      </>
    ),
  };
}
