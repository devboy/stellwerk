import { messageOf } from '../loading/parts.ts';
import { useEffect, useMemo, useState } from 'react';
import { useListed } from '../client/library';
import { backend } from '../backend';
import type { BundlePreview, Definition, ModuleChoice, Project } from '../generated/contracts';
import {
  bundleChoicesAreComplete,
  bundleTargetProject,
  bundleUpdateRemovalImpacts,
  collidingDefinitionIds,
} from '../model/bundleChoices';
import { freeID } from '../model/libraryDraft';

export type ApplyBundle = (
  bundle: File,
  choices: ModuleChoice[],
  target: Project,
  importedTargetIds: string[],
) => Promise<boolean>;
export type Choices = Record<string, { mode: 'create' | 'update'; targetId?: string }>;

/** A module file on its way in: looked into, decided module by module, then applied. */
export function useBundleImport(project: Project, given: File | null, onApplyBundle: ApplyBundle) {
  // The sheet it stands on asks for the library when it is opened.
  const listed = useListed(project.definitions, false);
  const [notice, setNotice] = useState('');
  const [bundle, setBundle] = useState<File | null>(null);
  const [preview, setPreview] = useState<BundlePreview | null>(null);
  const [choices, setChoices] = useState<Choices>({});
  const [working, setWorking] = useState(false);
  const collisions = useMemo(
    () => collidingDefinitionIds(preview?.definitions.map(({ definition }) => definition.id) ?? [], listed),
    [preview, listed],
  );

  const look = async (bundle: File | null) => {
    if (!bundle) return;
    setWorking(true);
    setNotice('');
    try {
      const next = await backend().previewModules({ bundle });
      setPreview(next);
      // A module that was missing takes its place again.
      const missing = new Set(project.definitions.filter(({ standIn }) => standIn).map(({ id }) => id));
      setChoices(
        Object.fromEntries(
          next.definitions.map(({ definition }) => [
            definition.id,
            missing.has(definition.id)
              ? { mode: 'update' as const, targetId: definition.id }
              : { mode: 'create' as const, targetId: freeID(definition.id, listed) },
          ]),
        ),
      );
    } catch (error) {
      setNotice(messageOf(error));
    } finally {
      setWorking(false);
    }
  };
  // A file that was opened elsewhere is looked into without being asked for again.
  useEffect(() => {
    if (!given) return;
    setBundle(given);
    void look(given);
  }, [given]);
  const apply = async () => {
    if (!preview || !bundle) return;
    const ids = preview.definitions.map(({ definition }) => definition.id);
    const selected = ids.flatMap(definitionId => {
      const choice = choices[definitionId];
      return choice?.targetId ? [{ definitionId, mode: choice.mode, targetId: choice.targetId }] : [];
    });
    if (!bundleChoicesAreComplete(ids, selected)) {
      setNotice('Say for each module whether to add it, or which one it replaces.');
      return;
    }
    setWorking(true);
    setNotice('');
    const saved = await onApplyBundle(
      bundle,
      selected,
      bundleTargetProject(project, preview.definitions, selected),
      selected.map(choice => choice.targetId!),
    );
    setWorking(false);
    if (saved) {
      setBundle(null);
      setPreview(null);
      setChoices({});
      setNotice('The modules are in. Undo takes them out again.');
    }
  };
  /** What would be lost by replacing the chosen module with this one. */
  const lost = (definition: Definition) => {
    const choice = choices[definition.id];
    return choice?.mode === 'update'
      ? bundleUpdateRemovalImpacts(project, choice.targetId ?? definition.id, definition)
      : { ports: [], controls: [] };
  };
  return {
    notice,
    bundle,
    preview,
    choices,
    working,
    collisions,
    listed,
    look,
    apply,
    lost,
    blocked: !!preview?.definitions.some(({ definition }) => {
      const { ports, controls } = lost(definition);
      return ports.length > 0 || controls.length > 0;
    }),
    choose(next: File | null) {
      setBundle(next);
      setPreview(null);
    },
    cancel() {
      setPreview(null);
      setChoices({});
    },
    decide(id: string, choice: Choices[string]) {
      setChoices(previous => ({ ...previous, [id]: choice }));
    },
  };
}
export type BundleImportState = ReturnType<typeof useBundleImport>;
