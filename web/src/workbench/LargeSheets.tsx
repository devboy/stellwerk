import { messageOf } from '../loading/parts.ts';
import { useEffect, useRef } from 'react';
import { CaseSettings } from '../casing/CaseSettings';
import { LibraryOverlay } from '../catalog/LibraryOverlay';
import type { DefinitionEditor } from '../catalog/useDefinitionEditor';
import { loadModules, moduleInFull } from '../client/library';
import type { useProject } from '../client/useProject';
import type { Case, Definition } from '../generated/contracts';
import { addOffRackInstance, withDefinitions } from '../model/commands';
import { oneModule } from '../model/selection';
import { CASE_MODE, definitionOfSheet, type RackInView, type Workbench } from './api';

type Props = {
  workbench: Workbench;
  store: ReturnType<typeof useProject>;
  editor: DefinitionEditor;
  onCaseDirty(dirty: boolean): void;
};

/** The module library and the case settings. They stay there while closed, so that drafts survive. */
export function LargeSheets(props: Props) {
  const { rack } = props.workbench;
  return <div className="large-sheets">{rack && <RackSheets {...props} rack={rack} />}</div>;
}

function RackSheets({ workbench, rack, store, editor, onCaseDirty }: Props & { rack: RackInView }) {
  const { sheet, openSheet, notify } = workbench,
    { project, change } = rack,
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
  /** What is being waited for, and the sheet it is wanted from: closing that ends the wish. */
  const waiting = useRef(new Set<string>()),
    sheetNow = useRef(sheet);
  sheetNow.current = sheet;
  const addToDesk = async (definitionId: string) => {
    const id = `instance-${crypto.randomUUID()}`;
    if (waiting.current.has(definitionId)) return false;
    waiting.current.add(definitionId);
    try {
      if (!moduleInFull(project.definitions, definitionId)) await loadModules([definitionId]);
    } catch (cause) {
      if (sheetNow.current === sheet) notify({ text: messageOf(cause), tone: 'problem' });
      return false;
    } finally {
      waiting.current.delete(definitionId);
    }
    const module = moduleInFull(project.definitions, definitionId);
    if (!module || sheetNow.current !== sheet) return false;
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
    <>
      <LibraryOverlay
        rack={rack}
        open={sheet === 'library' || sheet === 'library:import' || !!opened}
        startOn={sheet === 'library:import' ? 'import' : 'grid'}
        moduleFile={workbench.moduleFile}
        disabled={disabled}
        editor={editor}
        onClose={() => openSheet(null)}
        onSave={saveDefinition}
        onCreate={createDefinition}
        onAddToDesk={addToDesk}
        onApplyBundle={store.applyBundle}
      />
      <CaseSettings
        rack={rack}
        warnings={store.warnings}
        open={sheet === 'case'}
        disabled={disabled}
        onSave={saveCase}
        onDirtyChange={onCaseDirty}
        onResize={() => openSheet(CASE_MODE)}
        onClose={() => openSheet(null)}
      />
    </>
  );
}
