import type { Gear } from '../generated/contracts.ts';
import type { Elsewhere } from '../client/desk/racks.ts';
import { deskTitle, devicesOn } from '../model/desk/deskTitle.ts';
import type { Notice } from './api.ts';

/** What is said when there is nothing left to undo on the desk in view, and the last change was made on another one. */
export function elsewhereNotice(
  place: Elsewhere,
  rackName: (rack: string) => string,
  gear: ReadonlyMap<string, Gear>,
  goThere: () => void,
): Notice {
  const name =
    'rack' in place
      ? rackName(place.rack)
      : deskTitle({
          name: place.desk.name,
          racks: place.desk.things.flatMap(({ rack }) => (rack ? [rackName(rack)] : [])),
          devices: devicesOn(place.desk, gear),
        });
  return {
    text: `Nothing left to undo here. The last change was on ${name}.`,
    action: { label: 'Go there', run: goThere },
  };
}
