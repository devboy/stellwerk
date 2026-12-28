import { useRef } from 'react';
import { useGear } from '../../client/gear';
import { pageDesks } from '../../client/store/pageDesks';
import { useKept } from '../../client/store/useKept';
import { counted } from '../../model/counted';
import { deskTitle, devicesOn } from '../../model/desk/deskTitle';
import type { Workbench } from '../../workbench/api';

/** A desk without a rack as the list of racks names it. */
export type DeskRow = { id: string; name: string; detail: string; openNow: boolean };

/**
 * The desks without a rack, which are listed beside the racks as each is found in no other way, with opening and
 * deleting them. They are read only while the list is shown.
 */
export function useDeskRows(workbench: Workbench, shown: boolean) {
  const desks = useKept(pageDesks, held => held, shown),
    gear = useGear(shown);
  const latest = useRef(workbench);
  latest.current = workbench;
  const known = new Map(gear.map(device => [device.id, device]));
  // Until the gear is read, a device has no name to be called by.
  const rows: readonly DeskRow[] = ((gear.length && desks.value?.desks) || []).flatMap(({ desk }) => {
    const devices = devicesOn(desk, known);
    // One that names a rack stands with that rack, also while the rack is deleted.
    if (!devices.length || desk.things.some(({ rack }) => rack)) return [];
    const openNow = workbench.deskName !== null && desk.id === workbench.desk?.id;
    const holds = [counted(devices.length, 'device'), desk.cables.length && counted(desk.cables.length, 'cable')];
    return [
      {
        id: desk.id,
        name: deskTitle({ name: desk.name, devices }),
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
