import { useRef } from 'react';
import { useGear } from '../../client/gear';
import { pageDesks } from '../../client/store/pageDesks';
import { pageRackList } from '../../client/store/pageRackList';
import { useKept } from '../../client/store/useKept';
import { counted } from '../../model/counted';
import { deskTitle, devicesOn } from '../../model/desk/deskTitle';
import { deskInSight } from '../../model/desk/inSight';
import { goesByItself } from '../../model/desk/leftDesk';
import type { Workbench } from '../../workbench/api';
import { deletedOnes } from '../model/workspace';

/** A desk without a rack as the list of racks names it. */
export type DeskRow = { id: string; name: string; detail: string; openNow: boolean };

/**
 * The desks without a rack, which are listed beside the racks as each is found in no other way, with opening and
 * deleting them. They are read only while the list is shown.
 */
export function useDeskRows(workbench: Workbench, shown: boolean) {
  const desks = useKept(pageDesks, held => held, shown),
    list = useKept(pageRackList, held => held.value, shown),
    gear = useGear(shown);
  const latest = useRef(workbench);
  latest.current = workbench;
  const known = new Map(gear.map(device => [device.id, device]));
  const deleted = new Set(list && deletedOnes(list).versions.map(({ id }) => id));
  // Until the gear is read, a device has no name to be called by.
  const rows: readonly DeskRow[] = ((gear.length && list && desks.value?.desks) || []).flatMap(({ desk: kept }) => {
    const desk = deskInSight(kept, deleted),
      devices = devicesOn(desk, known);
    if (!devices.length || !goesByItself(kept, list!.versions)) return [];
    const openNow = workbench.deskName !== null && desk.id === workbench.desk?.id;
    const holds = [counted(devices.length, 'device'), desk.cables.length && counted(desk.cables.length, 'cable')];
    return [
      {
        id: desk.id,
        name: deskTitle(devices),
        detail: [openNow && 'Open now', holds.filter(Boolean).join(', ')].filter(Boolean).join(' · '),
        openNow,
      },
    ];
  });
  return {
    rows,
    open(id: string) {
      latest.current.openSheet(null);
      void latest.current.openDesk(id).then(done => done && latest.current.camera({ to: 'desk' }));
    },
    remove(id: string) {
      const { name } = rows.find(row => row.id === id)!;
      void latest.current.deleteDesk(id).then(done => {
        if (done)
          latest.current.notify({
            text: `Deleted ${name}`,
            ofOwnRacks: true,
            action: { label: 'Undo', run: () => latest.current.undo() },
          });
      });
    },
  };
}
