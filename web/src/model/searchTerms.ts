import { FIELDS, matchModule } from './moduleMatch.ts';
import type { Definition, Instance } from '../generated/contracts.ts';
import { MONITOR_MODULE } from './desk/speakers.ts';
import { jackWords, listedModules } from './listing.ts';
import { panelChoices, panelOptions, withPanel, type PanelOption } from './moduleLook.ts';
import { createNames } from './names.ts';
import type { Placed } from './patched.ts';
import { formatOf, type RowFormat } from './rowFormat.ts';
import { isReal } from './placement.ts';
import { getSceneModules, indexProject } from './projectIndex.ts';

/** Which modules someone means: words anywhere, and a width such as `8hp`, `<=12hp` or `fits`. */
export type ModuleQuery = { words: readonly string[]; hp: { from: number; to: number } | null; fits: boolean };

export function readModuleQuery(text: string): ModuleQuery {
  let hp: ModuleQuery['hp'] = null,
    fits = false;
  const rest = text
    .toLocaleLowerCase()
    .replace(/(<=?|>=?|up to\s+)?\s*(\d+)\s*hp\b/g, (_, sign: string | undefined, digits: string) => {
      const width = Number(digits);
      hp = !sign
        ? { from: width, to: width }
        : sign.startsWith('>')
          ? { from: sign === '>' ? width + 1 : width, to: Infinity }
          : { from: 0, to: sign === '<' ? width - 1 : width };
      return ' ';
    })
    .replace(/\bfits\b/g, () => {
      fits = true;
      return ' ';
    });
  return { words: rest.split(/\s+/).filter(Boolean), hp, fits };
}

/** By name, the same everywhere and quick over a long list. */
const byName = new Intl.Collator().compare;

/** A match that is neither in the name nor in the maker's. */
export const LOOSE = 4;

/** How well words fit: they begin the name, begin the maker's name, begin some word of either, are somewhere in them, or are not. */
export function matchRank(words: readonly string[], name: string, maker = ''): number {
  const [own, by, whole] = [name.toLocaleLowerCase(), maker.toLocaleLowerCase(), words.join(' ')],
    parts = `${own} ${by}`.split(/[\s,/·-]+/);
  if (own.startsWith(whole)) return 0;
  if (by.startsWith(whole)) return 1;
  if (words.every(word => parts.some(part => part.startsWith(word)))) return 2;
  return words.every(word => `${own} ${by}`.includes(word)) ? 3 : LOOSE;
}

/** The free stretches of every row, widest first; none where there is no case. */
export function freeStretches(project: Placed): { rowId: string; label: string; hp: number; format?: RowFormat }[] {
  const { definitionOf } = indexProject(project),
    { rows = [], placements = [] } = project.case ?? {};
  return rows
    .flatMap(({ id, label, capacityHp, format }) => {
      let end = 0;
      const gaps: number[] = [];
      for (const { instanceId, xHp } of placements.filter(({ rowId }) => rowId === id).sort((a, b) => a.xHp - b.xHp)) {
        gaps.push(xHp - end);
        end = Math.max(end, xHp + (definitionOf(instanceId)?.hp ?? 0));
      }
      return [...gaps, capacityHp - end]
        .filter(hp => hp > 0)
        .map(hp => ({ rowId: id, label, hp, ...(format && { format }) }));
    })
    .sort((a, b) => b.hp - a.hp);
}

export type FoundModule = {
  key: string;
  definition: Definition;
  /** Lies on the desk already. */ instance: Instance | null;
  name: string;
  /** The first row with room for it. */ fitsIn: string | null;
  /** The part of its description that was asked for, for one that is listed only because of it. */
  excerpt: string | null;
  /** The faceplates to choose from, with the one shown marked. One that lies on the desk has its own. */
  panels: readonly PanelOption[];
  /** The faceplate the words ask for. */
  asked: string | null;
};
type Candidate = Omit<FoundModule, 'excerpt'> & { names: readonly string[] };

/** The faceplate that words such as "black" ask for, beside the name of the module itself. */
function panelAsked(words: readonly string[], definition: Definition): string | null {
  const known = `${definition.manufacturer} ${definition.model}`.toLocaleLowerCase(),
    others = words.filter(word => !known.includes(word));
  let asked: string | null = null,
    most = 0;
  for (const { id, name, finish = '' } of panelChoices(definition)) {
    const text = ` ${name} ${finish}`.toLocaleLowerCase(),
      count = others.filter(word => text.includes(` ${word}`)).length;
    if (count > most) {
      asked = id;
      most = count;
    }
  }
  return asked;
}

/**
 * Modules that could go into the rack: those on the desk, and every module of the rack and of the library. Those found
 * by their name come first, then by their maker, then by what their
 * description says; within each, those on the desk before the library, and of two that match as well an accessory, such as
 * an expander, after the module that is not one. Only while nothing is found like that do the
 * labels of jacks count. Without a case nothing is said about what fits.
 */
export function findModules(
  project: Placed,
  text: string,
  lastTaken: Readonly<Record<string, string>> = {},
  library: readonly Definition[] = [],
): FoundModule[] {
  const { words, hp, fits } = readModuleQuery(text),
    free = freeStretches(project),
    { placements } = indexProject(project),
    names = createNames(project);
  const describe = (
    definition: Definition,
    instance: Instance | null,
    name: string,
    more: Partial<Candidate> = {},
  ): Candidate => ({
    key: instance?.id ?? definition.id,
    definition,
    instance,
    name,
    fitsIn: free.find(stretch => stretch.hp >= definition.hp && stretch.format === formatOf(definition))?.label ?? null,
    names: [name, definition.model, definition.variant],
    panels: [],
    asked: null,
    ...more,
  });
  const lying = getSceneModules(project)
    .filter(
      ({ instance }) =>
        (instance.status === 'off-rack' || instance.status === 'planned') && !placements.has(instance.id),
    )
    .map(({ instance, definition }) => describe(definition, instance, names.module(instance.id)));
  // A source record is no module to add, and the speakers took the place of the monitor module.
  const unoffered = new Set([
    MONITOR_MODULE,
    ...project.instances.filter(instance => !isReal(instance)).map(({ definitionId }) => definitionId),
  ]);
  const others = listedModules(project.definitions, library)
    .filter(({ id, standIn }) => !standIn && !unoffered.has(id))
    .map(definition => {
      const asked = panelAsked(words, definition),
        variant = asked ?? lastTaken[definition.id],
        look = withPanel(definition, variant);
      return describe(look, null, definition.model, {
        names: [
          definition.model,
          look.variant,
          ...panelChoices(definition).flatMap(({ name, finish }) => [name, finish ?? '']),
        ],
        panels: panelOptions(definition, variant),
        asked,
      });
    });
  const wanted = [...lying, ...others].filter(
    ({ definition, fitsIn }) =>
      (!hp || (definition.hp >= hp.from && definition.hp <= hp.to)) && (!fits || !project.case || fitsIn !== null),
  );
  const textOf = ({ definition, names }: Candidate) => ({
    names,
    maker: definition.manufacturer,
    kinds: definition.does ?? [],
    description: definition.description,
    format: formatOf(definition),
  });
  const found = wanted.flatMap(item => {
    const match = matchModule(words, textOf(item));
    return match ? [{ item, match }] : [];
  });
  if (found.length) {
    return found
      .sort(
        (a, b) =>
          FIELDS.indexOf(a.match.field) - FIELDS.indexOf(b.match.field) ||
          Number(!a.item.instance) - Number(!b.item.instance) ||
          a.match.rank - b.match.rank ||
          // Of two that match as well, the instrument comes before what is made to go with one.
          Number(!!a.item.definition.accessory) - Number(!!b.item.definition.accessory) ||
          byName(a.item.name, b.item.name),
      )
      .map(({ item, match }) => ({ ...item, excerpt: match.excerpt }));
  }
  const byJack = wanted.filter(({ definition }) => {
    const labels = jackWords(definition).toLocaleLowerCase();
    return words.every(word => labels.includes(word));
  });
  return byJack
    .sort((a, b) => Number(!a.instance) - Number(!b.instance) || byName(a.name, b.name))
    .map(item => ({ ...item, excerpt: null }));
}
