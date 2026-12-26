import type { Definition, Project } from '../generated/contracts';
import { removalImpact } from './libraryDraft.ts';

export type BundleChoice = { definitionId: string; mode: 'create' | 'update'; targetId?: string };

export function collidingDefinitionIds(incoming: string[], current: readonly Definition[]): Set<string> {
  const existingIds = new Set(current.map(definition => definition.id));
  return new Set(incoming.filter(id => existingIds.has(id)));
}

export function bundleUpdateRemovalImpacts(
  project: Project,
  targetId: string,
  incoming: Definition,
): { ports: string[]; controls: string[] } {
  const target = project.definitions.find(definition => definition.id === targetId);
  if (!target) return { ports: [], controls: [] };
  const ports = target.ports
    .filter(port => !incoming.ports.some(next => next.id === port.id))
    .flatMap(port => removalImpact(project, targetId, 'port', port.id));
  const controls = [
    ...new Set(
      target.controls
        .filter(control => !incoming.controls.some(next => next.id === control.id))
        .flatMap(control => removalImpact(project, targetId, 'control', control.id, incoming.controls)),
    ),
  ];
  return { ports, controls };
}

export function bundleTargetProject(
  project: Project,
  incoming: { definition: Definition }[],
  choices: BundleChoice[],
): Project {
  const definitions = [...project.definitions];
  for (const choice of choices) {
    const source = incoming.find(item => item.definition.id === choice.definitionId)?.definition;
    if (!source || !choice.targetId) continue;
    const replacement = { ...source, id: choice.targetId };
    if (choice.mode === 'create') definitions.push(replacement);
    else {
      const targetIndex = definitions.findIndex(definition => definition.id === choice.targetId);
      // One of the library that the rack does not hold yet.
      definitions.splice(targetIndex < 0 ? definitions.length : targetIndex, targetIndex < 0 ? 0 : 1, replacement);
    }
  }
  return { ...project, definitions };
}

export function bundleTargetMatches(current: Project, target: Project, importedTargetIds: string[]): boolean {
  const importedIds = new Set(importedTargetIds);
  const currentDefinitions = current.definitions
    .map(definition => {
      if (!importedIds.has(definition.id)) return definition;
      return {
        ...definition,
        ...(definition.panelAsset ? { panelAsset: { ...definition.panelAsset, path: '' } } : {}),
        ...(definition.modelAsset ? { modelAsset: { ...definition.modelAsset, path: '' } } : {}),
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
  const expectedDefinitions = target.definitions
    .map(definition => ({ ...definition }))
    .sort((left, right) => left.id.localeCompare(right.id));
  return (
    JSON.stringify({ ...current, definitions: currentDefinitions }) ===
    JSON.stringify({ ...target, definitions: expectedDefinitions })
  );
}

export function bundleChoicesAreComplete(definitionIds: string[], choices: BundleChoice[]): boolean {
  if (
    new Set(choices.map(choice => choice.definitionId)).size !== choices.length ||
    choices.length !== definitionIds.length
  )
    return false;
  const choiceById = new Map(choices.map(choice => [choice.definitionId, choice]));
  return definitionIds.every(id => {
    const choice = choiceById.get(id);
    return Boolean(choice?.targetId && (choice.mode === 'create' || choice.mode === 'update'));
  });
}
