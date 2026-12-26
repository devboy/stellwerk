import { useEffect } from 'react';
import { CaseSettings } from '../casing/CaseSettings';
import { LibraryOverlay } from '../catalog/LibraryOverlay';
import type { DefinitionEditor } from '../catalog/useDefinitionEditor';
import type { useProject } from '../client/useProject';
import type { Case, Definition } from '../generated/contracts';
import { addOffRackInstance } from '../model/commands';
import { oneModule } from '../model/selection';
import { CASE_MODE, definitionOfSheet, type Workbench } from './api';

type Props = {
  workbench: Workbench;
  store: ReturnType<typeof useProject>;
  editor: DefinitionEditor;
  /** Counts up when another project takes this one's place, so that nothing typed for the old one stays. */
  contextVersion: number;
  onImportDraft(open: boolean): void;
  onCaseDirty(dirty: boolean): void;
};

/** The module library and the case settings. They stay there while closed, so that drafts survive. */
export function LargeSheets({ workbench, store, editor, contextVersion, onImportDraft, onCaseDirty }: Props) {
  const { project, sheet, openSheet, change, notify } = workbench,
    disabled = !workbench.canChange || store.busy;
  const opened = definitionOfSheet(sheet);
  useEffect(() => {
    if (opened) editor.edit(opened, true);
  }, [opened]);

  const saveDefinition = (next: Definition) =>
    change(current => ({
      ...current,
      definitions: current.definitions.map(item => (item.id === next.id ? next : item)),
    }));
  const createDefinition = (next: Definition) =>
    change(current =>
      current.definitions.some(({ id }) => id === next.id)
        ? current
        : { ...current, definitions: [...current.definitions, next] },
    );
  const addToDesk = async (definitionId: string) => {
    const id = `instance-${crypto.randomUUID()}`;
    if (!(await change(current => addOffRackInstance(current, definitionId, id)))) return false;
    openSheet(null);
    workbench.select(oneModule(id));
    workbench.camera({ to: 'modules', instanceIds: [id] });
    return true;
  };
  const saveCase = (next: Case) =>
    void change(current => ({ ...current, case: { ...next, placements: current.case.placements } })).then(saved => {
      if (saved) notify({ text: 'Case saved' });
    });

  return (
    <div className="large-sheets">
      <LibraryOverlay
        project={project}
        rack={workbench.document?.rack}
        open={sheet === 'library' || sheet === 'library:import' || !!opened}
        startOn={sheet === 'library:import' ? 'import' : 'grid'}
        disabled={disabled}
        editor={editor}
        onClose={() => openSheet(null)}
        onSave={saveDefinition}
        onCreate={createDefinition}
        onAddToDesk={addToDesk}
        onApplyBundle={store.applyBundle}
        onImportDraft={onImportDraft}
      />
      <CaseSettings
        key={contextVersion}
        project={project}
        warnings={store.warnings}
        open={sheet === 'case'}
        disabled={disabled}
        onSave={saveCase}
        onDirtyChange={onCaseDirty}
        onResize={() => openSheet(CASE_MODE)}
        onClose={() => openSheet(null)}
      />
    </div>
  );
}
