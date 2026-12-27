import { messageOf } from '../loading/parts.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadModules, moduleInFull, useArrivals, useListed } from '../client/library';
import { Button } from '../design';
import type { Definition, Project } from '../generated/contracts';
import { BundleImport, type ApplyBundle } from './BundleImport';
import { CatalogEditor } from './CatalogEditor';
import { exportBundle } from './exportBundle';
import { LibraryGrid } from './LibraryGrid';
import { duplicateDefinition, freeID } from '../model/libraryDraft';
import { editable } from './panelsDraft';
import { NewModule } from './NewModule';
import './catalog.css';
import type { DefinitionEditor } from './useDefinitionEditor';
import { WorkspaceOverlay } from '../views/WorkspaceOverlay';

type Page = 'grid' | 'new' | 'import';

/** The module library: a grid of modules, and one page each for editing, adding and importing them. */
export function LibraryOverlay({
  project,
  rack,
  open,
  startOn = 'grid',
  moduleFile,
  disabled,
  editor,
  onSave,
  onCreate,
  onAddToDesk,
  onApplyBundle,
  onClose,
}: {
  project: Project;
  /** The version whose library this is; none for the current rack. */ rack?: string;
  open: boolean;
  /** The page it opens on. */ startOn?: 'grid' | 'import';
  /** A module file to look into right away. */ moduleFile: File | null;
  disabled: boolean;
  editor: DefinitionEditor;
  onApplyBundle: ApplyBundle;
  onSave(definition: Definition): Promise<boolean>;
  onCreate(definition: Definition): Promise<boolean>;
  onAddToDesk(definitionId: string): Promise<boolean>;
  onClose(): void;
}) {
  const [page, setPage] = useState<Page>('grid');
  useEffect(() => {
    if (open) setPage(startOn);
  }, [open, startOn]);
  const [notice, setNotice] = useState('');
  const listed = useListed(project.definitions, open);
  const inLibrary = useMemo(() => listed.filter(({ standIn }) => !standIn), [listed]);
  useArrivals();
  const named = (id: string | null) => (id ? moduleInFull(project.definitions, id) : undefined);
  useEffect(() => {
    // What the rack holds is at hand already.
    const wanted = [editor.definitionId, editor.waitingId].filter((id): id is string => id !== null && !named(id));
    if (!wanted.length) return;
    let left = false;
    loadModules(wanted).catch((cause: Error) => {
      if (left) return;
      setNotice(messageOf(cause));
      if (editor.waitingId && wanted.includes(editor.waitingId)) editor.keepCurrent();
      else editor.close();
    });
    return () => void (left = true);
  }, [editor.definitionId, editor.waitingId]);
  /** One copy is waited for at a time, and only while the sheet is open. */
  const copying = useRef(false),
    openNow = useRef(open);
  openNow.current = open;
  const duplicate = (id: string) => {
    if (copying.current) return;
    copying.current = true;
    setNotice('');
    (named(id) ? Promise.resolve() : loadModules([id]))
      .then(
        async () => {
          if (openNow.current) await create(duplicateDefinition(named(id)!, freeID(id, listed)));
        },
        (cause: Error) => setNotice(messageOf(cause)),
      )
      .finally(() => (copying.current = false));
  };
  const definition = named(editor.definitionId),
    waiting = named(editor.waitingId);
  const finishEditing = () => {
    const { visiting } = editor;
    editor.close();
    if (visiting) onClose();
  };
  const back = () => {
    if (!definition) setPage('grid');
    else if (!editor.dirty || window.confirm('Discard the unsaved changes to this module?')) finishEditing();
  };
  const create = async (next: Definition) => {
    if (await onCreate(next)) {
      setPage('grid');
      editor.edit(next.id);
    }
  };
  const save = (ids?: string[], name?: string) => {
    setNotice('');
    void exportBundle(rack, ids, name).catch((error: unknown) => setNotice(messageOf(error)));
  };
  const title = definition
    ? `${definition.manufacturer} ${definition.model}`
    : { grid: 'Library', new: 'New module', import: 'Import modules' }[page];
  return (
    <WorkspaceOverlay
      title={title}
      open={open}
      onClose={onClose}
      onBack={definition || page !== 'grid' ? back : undefined}
      actions={
        !definition &&
        page === 'grid' && (
          <>
            <Button disabled={disabled} onClick={() => setPage('new')}>
              New module
            </Button>
            <Button disabled={disabled} onClick={() => setPage('import')}>
              Import
            </Button>
            <Button onClick={() => save()}>Export</Button>
          </>
        )
      }
    >
      {notice && (
        <p role="alert" className="library-blocker">
          {notice}
        </p>
      )}
      {waiting && (
        <div className="import-review" role="alertdialog" aria-label="Unsaved changes">
          <div>
            <strong>The changes to {definition?.model} are not saved.</strong>
            <p>Opening {waiting.model} would lose them.</p>
          </div>
          <Button onClick={editor.keepCurrent}>Keep editing</Button>
          <Button look="remove" onClick={editor.switchToWaiting}>
            Discard and open {waiting.model}
          </Button>
        </div>
      )}
      {definition ? (
        <CatalogEditor
          key={definition.id}
          definition={editable(definition)}
          project={project}
          onDirtyChange={editor.setDirty}
          disabled={disabled}
          onSave={value => {
            if (editor.dirty)
              void onSave(value).then(saved => {
                if (saved) finishEditing();
              });
            else finishEditing();
          }}
        />
      ) : (
        page === 'new' && <NewModule definitions={listed} disabled={disabled} onCreate={next => void create(next)} />
      )}
      <div hidden={!!definition || page !== 'grid'}>
        <LibraryGrid
          definitions={inLibrary}
          disabled={disabled}
          onOpen={id => editor.edit(id)}
          onAddToDesk={id => void onAddToDesk(id)}
          onDuplicate={({ id }) => duplicate(id)}
          onExport={({ id, model }) => save([id], model)}
        />
      </div>
      <div className="form-page library-imports" hidden={!!definition || page !== 'import'}>
        <BundleImport project={project} given={moduleFile} disabled={disabled} onApplyBundle={onApplyBundle} />
      </div>
    </WorkspaceOverlay>
  );
}
