import { useMemo } from 'react';
import { Button, NoticeLine } from '../design';
import type { useProject } from '../client/useProject';
import { describeChange } from '../model/changeSummary';
import { download } from './fileActions';
import { keyNames } from './keys';
import type { Workbench } from './api';
import type { useWorkbench } from './useWorkbench';
import type { ProjectImport } from './useProjectImport';

type Props = {
  store: ReturnType<typeof useProject>;
  view: ReturnType<typeof useWorkbench>;
  workbench: Workbench;
  importing: ProjectImport;
};

function Recovery({ store }: { store: Props['store'] }) {
  const { error, recoveryDraft, recoveryImportFile, recoveryFrom } = store;
  const save = () => {
    if (recoveryDraft)
      download(
        'stellwerk-unsaved-project.json',
        new Blob([JSON.stringify(recoveryDraft, null, 2)], { type: 'application/json' }),
      );
    else if (recoveryImportFile) download(recoveryImportFile.name, recoveryImportFile);
  };
  return (
    <div className="k-notice k-solid k-ui" role="alert">
      <span>
        {error ||
          `Saving is paused, because a change to ${recoveryFrom?.name ?? 'your rack'} was not saved. What you are typing stays.`}
      </span>
      <Button onClick={save}>Download it</Button>
      <Button look="remove" onClick={store.discardRecoveryDraft}>
        Discard it
      </Button>
    </div>
  );
}

/** The one line that says what matters most right now, with what can be done about it. */
export function NoticePlace({ store, view, workbench, importing }: Props) {
  const { needsReload, hasRecovery, error, lastChange, dismissLastChange, dismissError, load } = store,
    { notice } = view,
    { file } = importing;
  const changeText = useMemo(() => {
    if (!lastChange) return null;
    const { how, title, before, after, lead } = lastChange,
      what = title ?? describeChange(before, after, lead);
    return how === 'done' ? what : `${how === 'undone' ? 'Undone' : 'Redone'}: ${what ?? 'a detail'}`;
  }, [lastChange]);
  const line = () => {
    if (file)
      return (
        <div className="k-notice k-solid k-ui" role="alertdialog" aria-label="Import">
          <span>Replace this project with {file.name}?</span>
          <Button onClick={() => void importing.confirm()}>Replace</Button>
          <Button onClick={() => importing.choose(null)}>Cancel</Button>
        </div>
      );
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
    if (notice)
      return (
        <NoticeLine
          key={notice.serial}
          text={notice.text}
          tone={notice.tone}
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
    if (!lastChange || !changeText) return null;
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
