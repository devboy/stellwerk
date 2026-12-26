import type { Case, Project, Row } from '../generated/contracts.ts';
import { indexProject } from './projectIndex.ts';
import { CASES, TRAVEL_CASE, type CaseEntry } from './libraryCases.ts';
import { newRowId, travelCase, travelSize, UPRIGHT_BANK, type TravelSize } from './travelCase.ts';

export type CaseBody = NonNullable<Case['body']>;
/** A project in another case, and the modules that went to the desk for it. */
export type Recased = { project: Project; toDesk: readonly string[] };

export const bodyOf = (value: Case): CaseBody => value.body ?? 'lake';

/** The travel case that holds the same as this one: as wide as its widest row and with as many rows. */
export const travelSizeLike = (value: Case): TravelSize =>
  travelSize(value) ?? {
    hp: Math.max(...value.rows.map(row => row.capacityHp)),
    rows: value.rows.length - 2,
    base: true,
  };

/**
 * The case at another size. Only a travel case has other sizes. A row that comes back at the height, or in the bank,
 * where `earlier` had one that is gone since, is that row again, so that trying a size and going back costs nothing.
 */
export function sizedCase(value: Case, size: TravelSize, earlier: Case = value): Case {
  const { banks, rows } = travelCase(size, value),
    used = new Set(rows.map(row => row.id)),
    known = new Set(value.rows.map(row => row.id));
  const before = travelCase(travelSizeLike(earlier), earlier).rows;
  const slot = (row: Row, all: readonly Row[]) =>
    row.bankId === UPRIGHT_BANK
      ? all.filter(item => item.bankId === UPRIGHT_BANK && item.offsetMm > row.offsetMm).length
      : row.bankId;
  const was = new Map(before.map(row => [slot(row, before), row.id]));
  return {
    ...value,
    banks,
    rows: rows.map(row => {
      const old = known.has(row.id) ? undefined : was.get(slot(row, rows));
      return old === undefined || used.has(old) ? row : { ...row, id: old };
    }),
  };
}

/** The travel case that is this wide and otherwise holds what this case does. */
export function widened(value: Case, hp: number): Case {
  const travel = otherCase(value, TRAVEL_CASE);
  return sizedCase(travel, { ...travelSizeLike(travel), hp }, value);
}

/** The case without this upright row. The rows above move down; the last one stays. */
export function caseWithoutRow(value: Case, rowId: string): Case {
  const size = travelSize(value);
  if (!size || size.rows < 2 || !value.rows.some(row => row.id === rowId && row.bankId === UPRIGHT_BANK)) return value;
  return sizedCase({ ...value, rows: value.rows.filter(row => row.id !== rowId) }, { ...size, rows: size.rows - 1 });
}

/** Which case of the library this is: the travel case in any size, another one by its maker and model. */
export function entryOf(value: Case): CaseEntry | undefined {
  if (bodyOf(value) === 'travel') return TRAVEL_CASE;
  const own = value.specification;
  return CASES.find(
    ({ specification }) =>
      specification && specification.manufacturer === own?.manufacturer && specification.model === own?.model,
  );
}

/** Each kind of case has its own limits. Those of the one that is left are kept for the way back. */
function swappedLimits({ limits, otherLimits }: Case, stated?: Case['limits']): Pick<Case, 'limits' | 'otherLimits'> {
  const next = otherLimits ?? stated;
  return { ...(next && { limits: next }), ...(limits && { otherLimits: limits }) };
}

/** Another case of the library. Each row goes on in the row of the same number, counted from the top. */
export function otherCase(value: Case, entry: CaseEntry): Case {
  if (entryOf(value) === entry) return value;
  if (entry.body === 'travel') {
    return {
      body: 'travel',
      name: entry.name,
      placements: value.placements,
      sourceNotes: value.sourceNotes,
      geometryConfidence: entry.geometryConfidence,
      ...travelCase(travelSizeLike(value), value),
      ...swappedLimits(value),
    };
  }
  const ofEntry = entry as Case,
    taken = new Set(value.rows.slice(0, ofEntry.rows.length).map(row => row.id));
  const rows: Row[] = ofEntry.rows.map((row, index) => ({
    ...row,
    id: value.rows[index]?.id ?? (taken.has(row.id) ? newRowId() : row.id),
  }));
  // Own notes are only here: a travel case carries them along, and the library's stand in where there are none, as do
  // its limits.
  const limits =
    bodyOf(value) === 'travel'
      ? swappedLimits(value, ofEntry.limits)
      : { limits: ofEntry.limits, ...(value.otherLimits && { otherLimits: value.otherLimits }) };
  return {
    ...ofEntry,
    rows,
    placements: value.placements,
    sourceNotes: value.sourceNotes.length ? value.sourceNotes : ofEntry.sourceNotes,
    ...limits,
  };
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
  const size = travelSize(value);
  return size
    ? `${TRAVEL_CASE.name}, ${size.hp} HP, ${size.rows} row${size.rows === 1 ? '' : 's'}${size.base ? ' with base' : ''}`
    : (entryOf(value)?.name ?? value.name);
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
