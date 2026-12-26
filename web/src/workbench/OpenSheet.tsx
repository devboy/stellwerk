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
import type { SceneProps } from '../views/scene';

type Props = {
  workbench: WorkbenchInside;
  view: ReturnType<typeof useWorkbench>;
  shown: SceneProps['project'];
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
        <CommandSearch workbench={workbench} actions={gather([...coreActions(workbench), ...files], features, null)} />
      );
    case 'modules':
      return <ModuleSearch workbench={workbench} />;
    case 'place':
      return <PlaceSearch workbench={workbench} shown={shown} />;
    case 'keys':
      return (
        <KeySheet
          actions={[
            ...coreActions(workbench),
            ...features.flatMap(feature => feature.actions).filter(({ during }) => !during),
          ]}
          onClose={close}
        />
      );
    case 'patch':
      return <PatchSheet workbench={workbench} keep={features.find(({ forPatch }) => forPatch)?.forPatch} />;
    case 'display':
      return <DisplaySheet display={view.display} onClose={close} />;
    case 'about':
      return <AboutSheet onClose={close} />;
    default:
      return null;
  }
}
