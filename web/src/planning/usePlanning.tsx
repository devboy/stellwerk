import { useEffect, useMemo, useRef } from 'react';
import type { Feature, Workbench } from '../workbench/api';
import { Button, Sheet } from '../design';
import { useCompareSheet } from './ui/useCompareSheet';
import { useFactsSheet } from './ui/useFactsSheet';
import { useGuideSheet } from './ui/useGuideSheet';
import { useLinkedRack } from './ui/useLinkedRack';
import { useRackImport } from './import/useRackImport';
import { useStandInUpgrades } from './useStandInUpgrades';
import { LeftoverList, usePatchesSheet } from './ui/usePatchesSheet';
import { RACKS, useRacks } from './ui/useRacks';
import { useRackFile } from './ui/useRackFile';
import { usePlanner } from './usePlanner';
import './planning.css';

/** Racks and their variations, saved patches, comparison, the guide at the real rack, and free space. */
export function usePlanning(workbench: Workbench): Feature {
  const { planner, problem, retry, restore } = usePlanner(workbench),
    { sheet, openSheet } = workbench,
    startImport = useRef(() => {});
  const guide = useGuideSheet(workbench, planner),
    compare = useCompareSheet(workbench, planner, guide.rebuild),
    racks = useRacks(workbench, planner, compare.compareOutside, () => startImport.current()),
    patches = usePatchesSheet(workbench, planner),
    facts = useFactsSheet(workbench),
    imported = useRackImport(workbench, planner),
    linked = useLinkedRack(workbench, planner),
    file = useRackFile(workbench, planner, imported.choose);
  startImport.current = imported.start;
  useStandInUpgrades(workbench, planner);
  const unlock = useRef(() => {}),
    held = planner?.heldRack?.rack,
    heldName = planner?.heldRack?.name,
    isOpen = planner?.locked ?? false,
    allowsWhileLocked = planner?.allowsWhileLocked;
  unlock.current = () => void planner?.setLocked(false);
  const locked = useMemo(
    () =>
      held && allowsWhileLocked
        ? {
            rack: held,
            text: `The modules of ${heldName} are locked in place`,
            allows: allowsWhileLocked,
            // Only the open rack can be unlocked from here.
            action: isOpen ? { label: 'Unlock', run: () => unlock.current() } : undefined,
          }
        : null,
    [held, heldName, isOpen, allowsWhileLocked],
  );
  const lookAtChange = useRef(() => {});
  lookAtChange.current = compare.compareOutside;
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
        text: 'Your racks and patches cannot be opened. This one is fine.',
        tone: 'problem',
        action: { label: 'Look at it', run: () => openSheet(RACKS) },
      });
  }, [isMissing]);
  if (!planner) {
    // The rack works without any of this, so it only says so when asked.
    const text = problem ?? 'Racks and patches are still loading.';
    return {
      actions: [
        {
          id: 'planning.racks',
          title: 'Desks and racks',
          group: 'Plan',
          keys: ['b', 'o', 'm', 't', 'i'],
          run: () => openSheet(RACKS),
        },
        ...facts.actions,
      ],
      layer:
        facts.sheet ??
        (sheet === RACKS && (
          <Sheet size="beside" title="Desks and racks" onClose={() => openSheet(null)}>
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
    actions: [guide, compare, racks, imported, file, patches, facts].flatMap(part => part.actions),
    locked,
    patchName: planner.openPatch?.name,
    title: linked.title ?? imported.title ?? racks.title,
    namingDesk: racks.namingDesk,
    forPatch: patches.forPatch,
    opens: file.opens,
    opensExample: file.opensExample,
    saves: file.saves,
    layer: (
      <>
        {guide.sheet ?? compare.sheet ?? racks.sheet ?? patches.sheet ?? facts.sheet}
        {imported.sheet}
        {racks.question}
        {linked.card}
        {file.sheet}
        {leftovers && !sheet && (
          <div className="planning-aside k-shade k-ui">
            <LeftoverList leftovers={leftovers} onClose={planner.forgetLeftovers} />
          </div>
        )}
      </>
    ),
  };
}
