import { rackNameOf } from '../client/rackNames';
import { rackOfDocument } from '../client/inView/inView';
import { useMemo } from 'react';
import { Button, NoticeLine } from '../design';
import type { useProject } from '../client/useProject';
import { NewVersionNotice, useRelease, useReload } from '../release/views';
import { describeChange } from '../model/changeSummary';
import { download } from './fileActions';
import { keyNames } from './keys';
import type { Workbench } from './api';
import { showsNow } from './mayInterrupt';
import { useMayInterrupt } from './useMayInterrupt';
import type { useWorkbench } from './useWorkbench';

type Props = {
  store: ReturnType<typeof useProject>;
  view: ReturnType<typeof useWorkbench>;
  workbench: Workbench;
};

function Recovery({ store }: { store: Props['store'] }) {
  const { error, recoveryDraft, recoveryImportFile, recoveryFrom } = store;
  const save = () => {
    if (recoveryDraft)
      download({
        name: 'stellwerk-unsaved-project.json',
        content: new Blob(
          [JSON.stringify({ ...recoveryDraft, name: rackNameOf(rackOfDocument(recoveryFrom ?? null)) }, null, 2)],
          { type: 'application/json' },
        ),
      });
    else if (recoveryImportFile) download({ name: recoveryImportFile.name, content: recoveryImportFile });
  };
  return (
    <div className="k-notice k-solid k-ui" role="alert">
      <span>
        {error ||
          `Saving is paused, because a change to ${rackNameOf(rackOfDocument(recoveryFrom ?? null))} was not saved. What you are typing stays.`}
      </span>
      <Button onClick={save}>Download it</Button>
      <Button look="remove" onClick={store.discardRecoveryDraft}>
        Discard it
      </Button>
    </div>
  );
}

/** The one line that says what matters most right now, with what can be done about it. */
export function NoticePlace({ store, view, workbench }: Props) {
  const { needsReload, hasRecovery, error, lastChange, dismissLastChange, dismissError, load } = store,
    { notice } = view,
    may = useMayInterrupt(workbench);
  const { outdated } = useRelease();
  useReload(store.busy);
  const changeText = useMemo(() => {
    if (!lastChange) return null;
    const { how, title, before, after, lead, in: where } = lastChange,
      what = title ?? (before && describeChange(before, after, lead));
    if (how === 'done') return what;
    return `${how === 'undone' ? 'Undone' : 'Redone'}${where ? ` in ${rackNameOf(where)}` : ''}: ${what ?? 'a detail'}`;
  }, [lastChange]);
  const line = () => {
    if (needsReload)
      return (
        <NoticeLine
          key="reload"
          tone="problem"
          lasts={1e9}
          text={error || 'The project was changed elsewhere.'}
          action={{ label: 'Reload', run: () => void load() }}
          onLeave={() => {}}
        />
      );
    if (hasRecovery) return <Recovery store={store} />;
    if (error) return <NoticeLine key={error} tone="problem" text={error} onLeave={dismissError} />;
    if (outdated) return <NewVersionNotice />;
    const { lookOnly } = view.display;
    if (notice && showsNow(notice, may) && !(lookOnly && notice.ofOwnRacks))
      return (
        <NoticeLine
          key={notice.serial}
          text={notice.text}
          tone={notice.tone}
          lasts={notice.stays ? 1e9 : undefined}
          action={
            notice.action && {
              ...notice.action,
              run: () => {
                view.dismissNotice();
                notice.action!.run();
              },
            }
          }
          onLeave={view.dismissNotice}
        />
      );
    if (!lastChange || !changeText || lookOnly) return null;
    const action =
      lastChange.how === 'undone'
        ? { label: 'Redo', keys: keyNames('shift+mod+z'), run: workbench.redo }
        : { label: 'Undo', keys: keyNames('mod+z'), run: workbench.undo };
    return (
      <NoticeLine key={`change-${lastChange.serial}`} text={changeText} action={action} onLeave={dismissLastChange} />
    );
  };
  return <div className="notice-place">{line()}</div>;
}
