import { useRef } from 'react';
import { pageDesks } from '../../client/store/pageDesks';
import { pageGearShelf } from '../../client/store/pageGearShelf';
import { pageRackList } from '../../client/store/pageRackList';
import { useKept } from '../../client/store/useKept';
import { counted } from '../../model/counted';
import { deskTitle, devicesOn } from '../../model/desk/deskTitle';
import type { Workbench } from '../../workbench/api';
import { listDesks, type ListedRack } from '../model/deskList';

/** A desk as the list of desks and racks names it, with the racks on it. */
export type DeskRow = {
  id: string;
  name: string;
  /** The name of its own, or nothing. */
  own: string;
  /** What it is called without one. */
  unnamed: string;
  detail: string;
  openNow: boolean;
  racks: readonly ListedRack['version'][];
};

/**
 * The desks that are listed with their racks, and the racks on none of them, with opening, naming and deleting a desk.
 * The desks are read only while they are shown.
 */
export function useDeskRows(workbench: Workbench, shown: boolean) {
  const desks = useKept(pageDesks, held => held, shown),
    list = useKept(pageRackList, held => held.value, shown),
    gear = useKept(pageGearShelf, held => held, shown);
  const latest = useRef(workbench);
  latest.current = workbench;
  const known = new Map(gear.value?.map(device => [device.id, device]));
  // Half known, racks would stand in one place now and in another a moment later, under the keys and the pointer. So
  // nothing is listed until all is read. Where desks or gear cannot be read, the racks are listed by themselves.
  const ready = !!list && !!(desks.value || desks.trouble) && !!(gear.value || gear.trouble);
  const listed = ready ? listDesks((gear.value && desks.value?.desks.map(({ desk }) => desk)) || [], list) : null;
  const rows: DeskRow[] = (listed?.desks ?? [])
    .map(({ desk, racks }) => {
      const devices = devicesOn(desk, known),
        openNow = desk.id === workbench.desk?.id,
        unnamed = deskTitle({ racks: racks.map(({ name }) => name), devices });
      const holds = [
        racks.length && counted(racks.length, 'rack'),
        devices.length && counted(devices.length, 'device'),
      ];
      return {
        id: desk.id,
        name: desk.name ?? unnamed,
        own: desk.name ?? '',
        unnamed,
        detail: [openNow && 'Open now', holds.filter(Boolean).join(', ') || 'Nothing on it yet']
          .filter(Boolean)
          .join(' · '),
        openNow,
        racks,
      };
    })
    // By name, so that a change of one of them moves no other.
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    ready,
    rows,
    others: listed?.others ?? [],
    open(id: string) {
      latest.current.openSheet(null);
      void latest.current.openDesk(id).then(done => done && latest.current.camera({ to: 'desk' }));
    },
    rename: (id: string, name: string) => latest.current.renameDesk(id, name),
    remove(id: string) {
      const { name } = rows.find(row => row.id === id)!;
      void latest.current.deleteDesk(id).then(step => {
        if (step !== null)
          latest.current.notify({
            text: `Deleted ${name}`,
            ofOwnRacks: true,
            action: { label: 'Undo', run: () => void latest.current.undoStep(step) },
          });
      });
    },
  };
}
