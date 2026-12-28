import type { Connection, Definition, Endpoint, Instance, Project } from '../generated/contracts.ts';
import { indexProject } from './projectIndex.ts';
import { isReal } from './placement.ts';
import { withoutRemark } from './jackName.ts';
import { perProject } from './perProject.ts';
import type { Placed } from './patched.ts';

/** What things are called in lists: as short as possible, but never the same for two of them. */
export interface Names {
  module(instanceId: string): string;
  jack(endpoint: Endpoint): string;
  /** Module and jack, as in "Quadrax · OUT 1". */
  place(endpoint: Endpoint): string;
  /** Maker, model and jack without any shortening. */
  inFull(endpoint: Endpoint): string;
}

/** "Quadrax OUT 1 to Plonk TRIG", in whichever names the caller reads. */
export const cableWords = (
  { module, jack }: Pick<Names, 'module' | 'jack'>,
  { from, to }: Pick<Connection, 'from' | 'to'>,
) => `${module(from.instanceId)} ${jack(from)} to ${module(to.instanceId)} ${jack(to)}`;

/** A name not taken yet: "New rack", "New rack 2", "New rack 3". */
export function freeName(wanted: string, taken: (name: string) => boolean): string {
  let name = wanted;
  for (let number = 2; taken(name); number++) name = `${wanted} ${number}`;
  return name;
}

/** Drops a variant that the model repeats at its end, as in "Mix (Black Panel)" or "Metropolix - Black Panel". */
function withoutVariant({ model, variant }: Definition) {
  const bare = withoutRemark(model);
  if (bare !== model || !variant || !bare.toLowerCase().endsWith(variant.toLowerCase())) return bare || model;
  return bare.slice(0, -variant.length).replace(/[\s_-]+$/, '') || model;
}

/** Shortens every text on its own, except where that would make it look like another one. */
function shortened<Item>(
  items: readonly Item[],
  full: (item: Item) => string,
  short: (item: Item) => string,
): Map<Item, string> {
  const uses = new Map<string, number>();
  for (const item of items)
    for (const text of new Set([full(item), short(item)])) uses.set(text, (uses.get(text) ?? 0) + 1);
  return new Map(items.map(item => [item, uses.get(short(item)) === 1 ? short(item) : full(item)]));
}

/** Numbers the modules of the same kind in reading order of the case, with those outside it last. */
function numberTwins(project: Placed, models: ReadonlyMap<string, string>): Map<string, string> {
  const { placements } = indexProject(project),
    rows = new Map(project.case?.rows.map(({ id }, index) => [id, index]));
  const order = ({ id }: Instance) => {
    const place = placements.get(id);
    return place ? (rows.get(place.rowId) ?? 0) * 10000 + place.xHp : Infinity;
  };
  const alike = new Map<string, Instance[]>();
  for (const instance of project.instances) {
    if (!isReal(instance)) continue;
    const model = models.get(instance.definitionId) ?? instance.id;
    alike.set(model, [...(alike.get(model) ?? []), instance]);
  }
  return new Map(
    [...alike].flatMap(([model, instances]) =>
      instances.length === 1
        ? [[instances[0]!.id, model] as const]
        : instances
            .map((instance, index) => ({ instance, index }))
            .sort((a, b) => order(a.instance) - order(b.instance) || a.index - b.index)
            .map(({ instance }, index) => [instance.id, `${model} #${index + 1}`] as const),
    ),
  );
}

const LONG = 24,
  SHORT = 18;

/** The part of a long catalogue name that people say: up to its last number, or else the first words. Capitals from a catalogue become ordinary ones. */
function spoken(name: string): string {
  if (name.length <= LONG) return name;
  const words = name.split(/\s+/),
    kept: string[] = [];
  for (const word of words) {
    if (kept.length && [...kept, word].join(' ').length > SHORT) break;
    kept.push(word);
  }
  const numbered = kept.findLastIndex(word => /\d/.test(word)),
    short = numbered > 0 ? kept.slice(0, numbered + 1) : kept;
  return short
    .map(word => (/^[A-Z]{5,}$/.test(word) ? word[0] + word.slice(1).toLowerCase() : word))
    .join(' ')
    .replace(/[\s,/-]+$/, '');
}

export const createNames = perProject((project: Placed): Names => {
  const { definitionOf } = indexProject(project);
  const bare = shortened(project.definitions, ({ model }) => model, withoutVariant);
  const models = new Map(
    [
      ...shortened(
        project.definitions,
        definition => bare.get(definition)!,
        definition => spoken(bare.get(definition)!),
      ),
    ].map(([{ id }, name]) => [id, name]),
  );
  const modules = numberTwins(project, models);
  const jacks = new Map<string, ReadonlyMap<string, string>>();
  const jacksOf = (definition: Definition) => {
    const known = jacks.get(definition.id);
    if (known) return known;
    const names = new Map(
      [
        ...shortened(
          definition.ports,
          ({ label }) => label,
          ({ label }) => withoutRemark(label) || label,
        ),
      ].map(([{ id }, name]) => [id, name]),
    );
    jacks.set(definition.id, names);
    return names;
  };
  const module = (id: string) => modules.get(id) ?? definitionOf(id)?.model ?? id;
  const jack = ({ instanceId, portId }: Endpoint) => {
    const definition = definitionOf(instanceId);
    return (definition && jacksOf(definition).get(portId)) || portId;
  };
  return {
    module,
    jack,
    place: endpoint => `${module(endpoint.instanceId)} · ${jack(endpoint)}`,
    inFull: ({ instanceId, portId }) => {
      const definition = definitionOf(instanceId);
      return definition
        ? `${definition.manufacturer} ${definition.model}, ${definition.ports.find(({ id }) => id === portId)?.label ?? portId}`
        : `${instanceId}, ${portId}`;
    },
  };
});
