import type { Case, Project, Row } from '../generated/contracts.ts';
import { indexProject } from './projectIndex.ts';
import { sameSize, uprightRows, type CaseSize } from './caseSizes.ts';
import { bodyOf, CASES, DOEPFER_CASE, type LibraryCase } from './libraryCases.ts';

/** A project in another case, and the modules that went to the desk for it. */
export type Recased = { project: Project; toDesk: readonly string[] };

/** Which case of the library this is, in whatever size. */
export const entryOf = (value: Case): LibraryCase | undefined => CASES.find(entry => entry.holds(value));

/** The size the case has, where it can be chosen. */
export const sizeOf = (value: Case): CaseSize | undefined => entryOf(value)?.sizing.sizeOf(value);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What is said about the case at its new size. Back at the size it had before, that is what was said then. Elsewhere it
 * is what the maker says about this size, and nothing about another one; figures the user has given stay.
 */
function withFacts(entry: LibraryCase, value: Case, shaped: Case, earlier: Case): Case {
  const size = entry.sizing.sizeOf(shaped)!;
  const restored = entryOf(earlier) === entry && sameSize(size, entry.sizing.sizeOf(earlier));
  if (!restored && sameSize(size, entry.sizing.sizeOf(value))) return shaped;
  const makers = entry.makes(size),
    own = !same(value.limits, entry.makes(entry.sizing.sizeOf(value)!).limits);
  const facts = restored
    ? earlier
    : {
        name: entry.name,
        geometryConfidence: entry.geometryConfidence,
        specification: makers.specification,
        limits: own ? value.limits : makers.limits,
      };
  const { specification: _, limits: __, ...rest } = shaped;
  return {
    ...rest,
    // A case named by its maker alone has to go on saying which it is when that is left out.
    body: entry.body,
    name: facts.name,
    geometryConfidence: facts.geometryConfidence,
    ...(facts.specification && { specification: facts.specification }),
    ...(facts.limits && { limits: facts.limits }),
  };
}

/**
 * The case at another size. Only a case of the library has other sizes. A row that comes back at the height, or in the
 * bank, where `earlier` had one that is gone since, is that row again, so that trying a size and going back costs nothing.
 */
export function sizedCase(value: Case, size: CaseSize, earlier: Case = value): Case {
  const entry = entryOf(value);
  if (!entry) return value;
  const shaped = entry.sizing.resized(value, size),
    used = new Set(shaped.rows.map(row => row.id)),
    known = new Set(value.rows.map(row => row.id));
  const before = (entryOf(earlier) === entry ? earlier : entry.taking(earlier)).rows;
  const slot = (row: Row, all: readonly Row[]) =>
    all.filter(item => item.bankId === row.bankId && item.offsetMm > row.offsetMm).length + ` ${row.bankId}`;
  const was = new Map(before.map(row => [slot(row, before), row.id]));
  const rows = shaped.rows.map(row => {
    const old = known.has(row.id) ? undefined : was.get(slot(row, shaped.rows));
    return old === undefined || used.has(old) ? row : { ...row, id: old };
  });
  return withFacts(entry, value, { ...shaped, rows }, earlier);
}

/** The case that is this wide and otherwise holds what this one does: itself where its maker builds that wide. */
export function widened(value: Case, hp: number): Case {
  const own = entryOf(value),
    entry = own && hp <= own.sizing.range.hp.max ? own : DOEPFER_CASE,
    other = otherCase(value, entry);
  return sizedCase(other, { ...entry.sizing.sizeOf(other)!, hp }, value);
}

/** The case without this upright row. The rows above move down; the last one stays. */
export function caseWithoutRow(value: Case, rowId: string): Case {
  const entry = entryOf(value),
    size = entry?.sizing.sizeOf(value);
  const upright = uprightRows(value),
    stay = upright.filter(row => row.id !== rowId);
  if (!entry || !size || size.rows <= entry.sizing.range.rows.min || stay.length === upright.length || !stay.length)
    return value;
  const shorter = sizedCase(value, { ...size, rows: size.rows - 1 }),
    ids = new Map(uprightRows(shorter).map((row, index) => [row.id, stay[index]!.id]));
  return { ...shorter, rows: shorter.rows.map(row => ({ ...row, id: ids.get(row.id) ?? row.id })) };
}

/** Each kind of case has its own limits. Those of the one that is left are kept for the way back. */
function swappedLimits({ limits, otherLimits }: Case, stated?: Case['limits']): Pick<Case, 'limits' | 'otherLimits'> {
  const next = otherLimits ?? stated;
  return { ...(next && { limits: next }), ...(limits && { otherLimits: limits }) };
}

/** Another case of the library, holding what this one does as far as it can. */
export function otherCase(value: Case, entry: LibraryCase): Case {
  if (entryOf(value) === entry) return value;
  const next = entry.taking(value),
    { specification, limits } = entry.makes(entry.sizing.sizeOf(next)!);
  return { ...next, ...(specification && { specification }), ...swappedLimits(value, limits) };
}

/** Puts these modules on the desk. They keep settings and cables, and lie behind what is there already. */
function parked(project: Project, value: Case, ids: ReadonlySet<string>): Project {
  if (!ids.size) return { ...project, case: value };
  const gone = project.instances.filter(({ id }) => ids.has(id));
  return {
    ...project,
    instances: [
      ...project.instances.filter(({ id }) => !ids.has(id)),
      ...gone.map(item => (item.status === 'owned' ? { ...item, status: 'off-rack' as const } : item)),
    ],
    case: { ...value, placements: value.placements.filter(({ instanceId }) => !ids.has(instanceId)) },
  };
}

/** The modules that have no place in this case: their row is gone, or has become too small for them. */
export function notFitting(project: Project, next: Case): { rowGone: ReadonlySet<string>; over: ReadonlySet<string> } {
  const { definitionOf, rows } = indexProject(project),
    kept = new Map(next.rows.map(row => [row.id, row]));
  const rowGone = new Set<string>(),
    over = new Set<string>();
  for (const { instanceId, rowId, xHp } of project.case.placements) {
    const before = rows.get(rowId),
      after = kept.get(rowId),
      definition = definitionOf(instanceId);
    if (!after) rowGone.add(instanceId);
    // A module that stuck out before, as imported ones can, stays unless its row shrinks.
    else if (
      definition &&
      before &&
      ((xHp + definition.hp > after.capacityHp && after.capacityHp < before.capacityHp) ||
        (definition.panelHeightMm > after.pitchMm && after.pitchMm < before.pitchMm))
    )
      over.add(instanceId);
  }
  return { rowGone, over };
}

/**
 * The project in this case. Modules that fit stay exactly where they are, all others go to the desk; nothing is lost.
 * Gives back the same project if the case is the same one.
 */
export function recase(project: Project, next: Case): Recased {
  if (sameCase(project.case, next)) return { project, toDesk: [] };
  const { rowGone, over } = notFitting(project, next),
    ids = new Set([...rowGone, ...over]);
  return { project: parked(project, { ...next, placements: project.case.placements }, ids), toDesk: [...ids] };
}

/** A case in a few words, as a change to it is named. */
export function caseWords(value: Case): string {
  const entry = entryOf(value),
    size = entry?.sizing.sizeOf(value);
  return entry && size
    ? `${entry.name}, ${size.hp} HP, ${size.rows} row${size.rows === 1 ? '' : 's'}${size.base ? ' with base' : ''}`
    : value.name;
}

/** The same kind of case, banks and rows. */
export const sameCase = (a: Case, b: Case): boolean =>
  bodyOf(a) === bodyOf(b) && JSON.stringify([a.banks, a.rows]) === JSON.stringify([b.banks, b.rows]);

/** How large a case is to look at, whatever its rows are called. */
export const shapeOf = ({ banks, rows }: Case): string =>
  JSON.stringify([
    banks,
    rows.map(({ bankId, capacityHp, offsetMm, pitchMm }) => [bankId, capacityHp, offsetMm, pitchMm]),
  ]);

/** The names of the modules that would have to leave their places although they are locked. */
export function lockedOut(project: Project, next: Case): string[] {
  const { instances, definitionOf } = indexProject(project),
    { rowGone, over } = notFitting(project, next);
  return [...rowGone, ...over].flatMap(id => {
    const instance = instances.get(id);
    return instance?.locked ? [definitionOf(id)?.model ?? id] : [];
  });
}
