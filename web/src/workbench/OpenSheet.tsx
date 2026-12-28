import type { Project } from '../generated/contracts';
import { gather } from './actions';
import { AboutSheet } from './AboutSheet';
import type { Action, Feature } from './api';
import { CommandSearch } from './CommandSearch';
import { coreActions, type WorkbenchInside } from './coreActions';
import { DisplaySheet } from './DisplaySheet';
import { KeySheet } from './KeySheet';
import { ModuleSearch } from './ModuleSearch';
import { PatchSheet } from './PatchSheet';
import { PlaceSearch } from './PlaceSearch';
import type { useWorkbench } from './useWorkbench';
import { DeskChoice } from '../desk/DeskChoice';
import { DESK_CHOICE } from '../desk/useDesk';

type Props = {
  workbench: WorkbenchInside;
  view: ReturnType<typeof useWorkbench>;
  /** The rack as it is drawn, with the hand in it. */
  shown: Project | undefined;
  features: readonly Feature[];
  files: Action[];
};

/** The sheet of the workbench that is open above the rack, if one is. */
export function OpenSheet({ workbench, view, shown, features, files }: Props) {
  const { sheet, openSheet } = workbench,
    close = () => openSheet(null);
  switch (sheet) {
    case 'search':
      return (
        <CommandSearch
          workbench={workbench}
          actions={gather([...view.desk.actions, ...coreActions(workbench), ...files], features, null)}
        />
      );
    case 'modules':
      return workbench.rack && <ModuleSearch workbench={workbench} rack={workbench.rack} />;
    case 'place':
      // Only modules are placed, which there are with a rack alone.
      return shown && <PlaceSearch workbench={workbench} shown={shown} />;
    case 'keys':
      return (
        <KeySheet
          actions={[
            ...view.desk.actions,
            ...coreActions(workbench),
            ...features.flatMap(feature => feature.actions).filter(({ during }) => !during),
          ]}
          rack={!!workbench.rack}
          onClose={close}
        />
      );
    case 'patch':
      return (
        <PatchSheet
          workbench={workbench}
          keep={features.find(({ forPatch }) => forPatch)?.forPatch}
          between={view.desk.patch}
        />
      );
    case DESK_CHOICE: {
      const { gear, racks, studio, putStudio, putGear, putRack, askForRack, roomForRack } = view.desk.choice;
      /** On to what makes or opens a rack; it comes to the desk, unless there is no room there, which is said first. */
      const ask = (on: () => void) => () => {
        close();
        if (!roomForRack(on)) return;
        askForRack();
        on();
      };
      const newRack = () =>
        [...files, ...features.flatMap(feature => feature.actions)].find(action => action.id === 'planning.new')!.run();
      return (
        <DeskChoice
          gear={gear}
          racks={racks}
          studio={studio}
          onStudio={putStudio}
          onGear={putGear}
          onRack={putRack}
          onNewRack={ask(newRack)}
          onRackFile={ask(() => openSheet('files.load:beside'))}
          onModules={workbench.rack ? () => openSheet('modules') : undefined}
          onClose={close}
        />
      );
    }
    case 'display':
      return <DisplaySheet display={view.display} rack={!!workbench.rack} onClose={close} />;
    case 'about':
      return <AboutSheet onClose={close} />;
    default:
      return null;
  }
}
