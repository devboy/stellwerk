/** What a new version looks like in the app. */
import { lazy, useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { Button, NoticeLine, Sheet } from '../design';
import type { Workbench } from '../workbench/api';
import { askForReload, forgetNewVersion, loadPart, onRelease, releaseState } from './parts';

export const useRelease = () => useSyncExternalStore(onRelease, releaseState);

/** Loads the page anew once it was asked for and nothing is being saved any more. */
export function useReload(saving: boolean) {
  const { reload } = useRelease();
  useEffect(() => {
    if (reload && !saving) window.location.reload();
  }, [reload, saving]);
}

/** Long enough to be read and acted on; a part that fails after that says it again. */
const NOTICE_MS = 30_000;

export const NewVersionNotice = () => (
  <NoticeLine
    text="A new version of Stellwerk is out."
    lasts={NOTICE_MS}
    action={{ label: 'Reload', run: askForReload }}
    onLeave={forgetNewVersion}
  />
);

/** Stands where a sheet would have been that can't be loaded. */
function ReloadToSee({ workbench }: { workbench: Workbench }) {
  return (
    <Sheet size="beside" title="Reload to see this" onClose={() => workbench.openSheet(null)}>
      <Button look="main" onClick={askForReload}>
        Reload
      </Button>
    </Sheet>
  );
}

/** `React.lazy` for a sheet of the workbench. */
export const lazySheet = <Props extends { workbench: Workbench }>(
  load: () => Promise<{ default: ComponentType<Props> }>,
) => lazy(async () => (await loadPart(load)) ?? { default: ReloadToSee as ComponentType<Props> });
