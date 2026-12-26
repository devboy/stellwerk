import { useEffect, useState } from 'react';
import { loadModules, moduleInFull, useListed } from '../client/library';
import { backend } from '../backend';
import { BackendError } from '../backend/errors';
import type { CSVConflict, Definition, ModuleDraft, Project } from '../generated/contracts';
import { csvMetadataDraft, freeID, mergeCSVMetadata, moduleID } from '../model/libraryDraft';

/** The one module of the file that is being looked over before it goes in. */
export type CsvReview = {
  module: ModuleDraft;
  mode: 'create' | 'update';
  /** The module it updates. */
  targetId: string;
  draft: Definition;
  confirmed: boolean;
  /** Edits in the module editor that are not applied to the draft yet. */
  editorDirty: boolean;
};

const valid = ({ manufacturer, model, hp, depthMm }: Definition) =>
  Boolean(
    manufacturer.trim() &&
    model.trim() &&
    Number.isInteger(hp) &&
    hp >= 1 &&
    (depthMm === undefined || (Number.isFinite(depthMm) && depthMm >= 0)),
  );

type Options = {
  project: Project;
  onSave(definition: Definition): Promise<boolean>;
  onCreate(definition: Definition): Promise<boolean>;
  onDraftChange(open: boolean): void;
};

/** A ModularGrid export on its way in: looked into, then taken over one module at a time. */
export function useCsvImport({ project, onSave, onCreate, onDraftChange }: Options) {
  const listed = useListed(project.definitions);
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [modules, setModules] = useState<ModuleDraft[]>([]);
  const [conflicts, setConflicts] = useState<readonly CSVConflict[]>([]);
  const [review, setReview] = useState<CsvReview | null>(null);
  const [working, setWorking] = useState(false);
  useEffect(() => {
    onDraftChange(!!review);
  }, [!!review, onDraftChange]);
  /** A change to what is reviewed has to be confirmed again, unless it is the confirming. */
  const change = (fields: Partial<CsvReview>) =>
    setReview(current => current && { ...current, confirmed: false, ...fields });

  const look = async () => {
    if (!file) return;
    setWorking(true);
    setNotice('');
    try {
      const { modules: found } = await backend().previewModuleCSV({ csv: file });
      setConflicts([]);
      setModules(found);
      setReview(null);
    } catch (error) {
      if (error instanceof BackendError) setConflicts(error.conflicts);
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setWorking(false);
    }
  };
  const save = async () => {
    if (!review) return;
    const { module, mode, targetId, draft, editorDirty } = review;
    if (!valid(draft) || editorDirty) {
      setNotice('Finish the edits in the module form below first.');
      return;
    }
    if (mode === 'update') await loadModules([targetId]);
    const target = mode === 'update' ? moduleInFull(project.definitions, targetId) : undefined;
    if (mode === 'update' && !target) return;
    const next = target ? mergeCSVMetadata(target, module, draft) : draft;
    setWorking(true);
    const saved = target
      ? await onSave(next)
      : await onCreate({ ...next, id: freeID(moduleID(next.manufacturer, next.model), listed) });
    setWorking(false);
    if (saved) {
      setReview(null);
      setNotice('The module is in. Your rack and cables did not change.');
    }
  };
  return {
    notice,
    file,
    modules,
    listed,
    conflicts,
    review,
    working,
    look,
    save,
    change,
    draftValid: !!review && valid(review.draft),
    choose(next: File | null) {
      setFile(next);
      setModules([]);
      setConflicts([]);
      setReview(null);
    },
    select(module: ModuleDraft) {
      const named = moduleID(module.manufacturer ?? '', module.model),
        targetId = listed.find(definition => definition.id === named)?.id ?? '';
      setReview({
        module,
        mode: targetId ? 'update' : 'create',
        targetId,
        draft: csvMetadataDraft(module),
        confirmed: false,
        editorDirty: false,
      });
    },
    close() {
      setReview(null);
    },
  };
}
export type CsvImportState = ReturnType<typeof useCsvImport>;
