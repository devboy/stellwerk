import { cableJoint } from './leads.ts';
import type { Patched } from './patched.ts';
import type { Project } from '../generated/contracts.ts';
import { createNames } from './names.ts';
import { placeName, placeOf } from './place.ts';
import { getSceneModules } from './projectIndex.ts';
import { oneCable, oneModule, type Selection } from './selection.ts';
import { isReal } from './placement.ts';

export type FoundItem = {
  key: string;
  group: 'Modules' | 'Tags' | 'Cables';
  title: string;
  detail: string;
  color?: string;
} & ({ selection: Selection; tagId?: never } | { tagId: string; selection?: never });

/** Looks for modules, tags and cables that contain every word of the query. An empty query finds everything. */
export function findItems(project: Patched, query: string): FoundItem[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const names = createNames(project);
  const found: FoundItem[] = [];
  const add = (item: FoundItem, more: readonly unknown[]) => {
    const text = [item.title, item.detail, ...more].join(' ').toLocaleLowerCase();
    if (words.every(word => text.includes(word))) found.push(item);
  };
  const modules = getSceneModules(project)
    .filter(({ instance }) => isReal(instance))
    .sort((a, b) => a.definition.model.localeCompare(b.definition.model));
  for (const { instance, definition } of modules) {
    add(
      {
        key: instance.id,
        group: 'Modules',
        title: names.module(instance.id),
        detail: `${definition.manufacturer} · ${placeName(instance, placeOf(project, instance.id))}`,
        selection: oneModule(instance.id),
      },
      [
        definition.model,
        definition.variant,
        definition.description,
        `${definition.hp} HP`,
        instance.status,
        instance.id,
        instance.notes,
        ...definition.ports.flatMap(port => [port.label, port.direction, port.signal, port.voltage]),
      ],
    );
  }
  // A tag without cables has nothing to show.
  for (const tag of project.patch.paths.filter(({ connectionIds }) => connectionIds.length)) {
    add(
      {
        key: tag.id,
        group: 'Tags',
        title: tag.label,
        detail: `${tag.connectionIds.length} cable${tag.connectionIds.length === 1 ? '' : 's'}`,
        color: tag.color,
        tagId: tag.id,
      },
      [tag.annotation],
    );
  }
  for (const cable of project.patch.connections) {
    const { from, to } = cable,
      name = `${names.place(from)} ${cableJoint(project, cable)} ${names.place(to)}`;
    add(
      { key: cable.id, group: 'Cables', title: name, detail: '', color: cable.color, selection: oneCable(cable.id) },
      [cable.id, cable.annotation, names.inFull(from), names.inFull(to)],
    );
  }
  // What is named like the query comes before what merely mentions it, within each group.
  const named = ({ title }: FoundItem) => words.every(word => title.toLocaleLowerCase().includes(word));
  const groups = ['Modules', 'Tags', 'Cables'];
  return found.sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group) || Number(named(b)) - Number(named(a)));
}
