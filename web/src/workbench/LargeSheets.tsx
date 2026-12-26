import { useEffect } from 'react';
import { CaseSettings } from '../casing/CaseSettings';
import { LibraryOverlay } from '../catalog/LibraryOverlay';
import type { DefinitionEditor } from '../catalog/useDefinitionEditor';
import { loadModules, moduleInFull } from '../client/library';
import type { useProject } from '../client/useProject';
import type { Case, Definition } from '../generated/contracts';
import { addOffRackInstance, withDefinitions } from '../model/commands';
import { oneModule } from '../model/selection';
import { CASE_MODE, definitionOfSheet, type Workbench } from './api';

type Props = {
  workbench: Workbench;
  store: ReturnType<typeof useProject>;
  editor: DefinitionEditor;
  onImportDraft(open: boolean): void;
  onCaseDirty(dirty: boolean): void;
};

/** The module library and the case settings. They stay there while closed, so that drafts survive. */
export function LargeSheets({ workbench, store, editor, onImportDraft, onCaseDirty }: Props) {
  const { project, sheet, openSheet, change, notify } = workbench,
    disabled = !workbench.canChange || store.busy;
  const opened = definitionOfSheet(sheet);
  useEffect(() => {
    if (opened) editor.edit(opened, true);
  }, [opened]);

  /** A module of the library that is changed becomes one the rack holds. */
  const saveDefinition = (next: Definition) =>
    change(current => ({
      ...current,
      definitions: current.definitions.some(({ id }) => id === next.id)
        ? current.definitions.map(item => (item.id === next.id ? next : item))
        : [...current.definitions, next],
    }));
  const createDefinition = (next: Definition) => change(current => withDefinitions(current, [next]));
  const addToDesk = async (definitionId: string) => {
    const id = `instance-${crypto.randomUUID()}`;
    await loadModules([definitionId]);
    const module = moduleInFull(project.definitions, definitionId);
    if (!module) return false;
    if (!(await change(current => addOffRackInstance(withDefinitions(current, [module]), definitionId, id))))
      return false;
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
