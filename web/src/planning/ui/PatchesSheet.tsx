import { useEffect, useRef } from 'react';
import { Button, Empty, IconButton, ListRow, Sheet, TextArea } from '../../design';
import { useSavedText } from '../../views/useSavedText';
import type { Project } from '../../generated/contracts';
import { allCablesWords, countCables, TO_THE_DESK } from '../../model/cableCount';
import { cablesAt } from '../../model/desk/around';
import { placePatch } from '../model/savedPatch';
import { deletedOnes, freeAmong } from '../model/workspace';
import type { Planner } from '../usePlanner';
import { NameForm, Rows, RowWithTools, when } from './parts';
import type { Asking } from './usePatchesSheet';

function PatchNote({ planner, id, note }: { planner: Planner; id: string; note: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const field = root.current!.querySelector('textarea')!;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);
  // Leaving the note by a key goes back to its row, so that the arrow keys go on from there.
  const backToRow = () => {
    const row = root.current?.closest('.planning-row')?.querySelector<HTMLElement>('.k-row');
    setTimeout(() => {
      if (document.activeElement === document.body) row?.focus({ preventScroll: true });
    });
  };
  return (
    <div
      ref={root}
      onKeyDownCapture={({ key, metaKey, ctrlKey }) => {
        if (key === 'Escape' || (key === 'Enter' && (metaKey || ctrlKey))) backToRow();
      }}
    >
      <TextArea label="Note" rows={2} maxLength={4000} {...useSavedText(note, text => planner.notePatch(id, text))} />
    </div>
  );
}

type Props = {
  planner: Planner;
  project: Project;
  /** The name of the patch shown in the rack without being plugged in. */
  shown: { name: string } | null;
  asking: Asking;
  onAsk(next: Asking): void;
  showDeleted: boolean;
  onShowDeleted(show: boolean): void;
  onHere(id: string): void;
  /** Plugs this patch in, or with null takes all cables out, asking first about cables that are not saved. */
  onWant(id: string | null): void;
  onReplace(id: string | null): void;
  onSave(name: string): Promise<unknown>;
  onClose(): void;
};

/** The list of saved patches with what can be done to each, and the questions that brings up. */
export function PatchesSheet({
  planner,
  project,
  shown,
  asking,
  onAsk: setAsking,
  showDeleted,
  onShowDeleted,
  onHere,
  onWant: wantOther,
  onReplace: replace,
  onSave: save,
  onClose: close,
}: Props) {
  const { patches, openPatch, unsavedCables } = planner,
    deleted = deletedOnes(planner.workspace).patches,
    { around } = planner.workbench,
    count = countCables(project, cablesAt(around)),
    cables = count.rack + count.desk,
    pluggedIn = allCablesWords(count, TO_THE_DESK);
  const looking = (name: string) => `Looking at ${name}, not plugged in.`;
  const saveForm = (action: string) => (
    <NameForm
      label="Name of the patch"
      proposal={freeAmong('Patch', patches)}
      action={action}
      onName={save}
      onClose={() => setAsking(null)}
    />
  );
  const present = openPatch
    ? `${openPatch.name} is plugged in`
    : cables
      ? `Plugged in, not saved as a patch: ${pluggedIn}`
      : 'No cables plugged in';
  return (
    <Sheet
      size="beside"
      title="Patches"
      detail={shown ? looking(shown.name) : present}
      mayRead={[present, ...patches.map(({ name }) => looking(name))]}
      onClose={close}
    >
      <div data-testid="planning-patches">
        {asking?.for === 'replace' && (
          <section className="planning-question" role="alertdialog" aria-label="Keep the present cables?">
            <p>
              {asking.id
                ? `${patches.find(({ id }) => id === asking.id)?.name} takes the place of what is plugged in: ${pluggedIn}.`
                : `This takes out all that is plugged in: ${pluggedIn}.`}{' '}
              They are not saved as a patch yet.
            </p>
            {saveForm('Save, then go on')}
            <Button onClick={() => replace(asking.id)}>Go on without saving</Button>
          </section>
        )}
        {asking?.for === 'save' && saveForm('Save')}
        {!patches.length && asking === null && (
          <Empty
            title="No patches yet"
            text="Save the cables with their colours, tags, notes and control positions, and plug them in again whenever you like."
          />
        )}
        <Rows label="Saved patches">
          {patches.map(patch => {
            const { missing } = placePatch(project, patch, around);
            return (
              <RowWithTools
                key={patch.id}
                onHere={() => onHere(patch.id)}
                tools={
                  <>
                    {unsavedCables && (
                      <IconButton
                        icon="cable"
                        label="Put the present cables into it"
                        keys={['U']}
                        side="left"
                        onClick={() => void planner.updatePatch(patch.id)}
                      />
                    )}
                    <IconButton
                      icon="edit"
                      label="Rename"
                      keys={['R']}
                      side="left"
                      onClick={() => setAsking({ for: 'name', id: patch.id })}
                    />
                    <IconButton
                      icon="guide"
                      label="Note"
                      keys={['E']}
                      side="left"
                      onClick={() => setAsking({ for: 'note', id: patch.id })}
                    />
                    <IconButton
                      icon="remove"
                      label="Delete"
                      keys={['⌫']}
                      side="left"
                      onClick={() => void planner.removePatch(patch.id)}
                    />
                  </>
                }
                below={
                  asking?.for === 'name' && asking.id === patch.id ? (
                    <NameForm
                      label="Name"
                      proposal={patch.name}
                      action="Rename"
                      onClose={() => setAsking(null)}
                      onName={name =>
                        planner.renamePatch(patch.id, name).then(done => {
                          if (done) setAsking(null);
                        })
                      }
                    />
                  ) : asking?.for === 'note' && asking.id === patch.id ? (
                    <div className="planning-name" onBlur={() => setAsking(null)}>
                      <PatchNote planner={planner} id={patch.id} note={patch.note ?? ''} />
                    </div>
                  ) : (
                    patch.note && <p className="planning-row__note k-small">{patch.note}</p>
                  )
                }
              >
                <ListRow
                  onPoint={pointed => {
                    if (pointed) onHere(patch.id);
                  }}
                  title={patch.name}
                  icon="cable"
                  on={patch === openPatch}
                  detail={[
                    `${allCablesWords(countCables(patch, patch.away ?? []), TO_THE_DESK)} in this saved patch`,
                    missing.length && `${missing.length} without a place here`,
                    when(patch.updatedAt),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  onClick={() => wantOther(patch.id)}
                />
              </RowWithTools>
            );
          })}
        </Rows>
        <div className="planning-actions">
          <Button look="main" icon="plus" keys={['S']} disabled={!cables} onClick={() => setAsking({ for: 'save' })}>
            Save these cables
          </Button>
          <Button keys={['N']} disabled={!cables} onClick={() => wantOther(null)}>
            Start without cables
          </Button>
        </div>
        {deleted.length > 0 && (
          <details
            className="planning-deleted"
            open={showDeleted}
            onToggle={event => onShowDeleted(event.currentTarget.open)}
          >
            <summary>{deleted.length} deleted, can be brought back</summary>
            {deleted.map(patch => (
              <ListRow
                key={patch.id}
                title={patch.name}
                detail={`Deleted ${when(patch.deletedAt!)}`}
                fact="Bring back"
                onClick={() => void planner.restorePatch(patch.id)}
              />
            ))}
          </details>
        )}
      </div>
    </Sheet>
  );
}
