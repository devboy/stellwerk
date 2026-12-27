import {
  PITCH_MM,
  SHALLOW_PITCH_MM,
  type Case,
  type CaseSpecification,
  type Project,
  type Row,
} from '../generated/contracts.ts';
import { equalValue } from './equalValue.ts';
import { indexProject } from './projectIndex.ts';
import { newRowId, rowsWords, uprightRows, widestHp, type CaseSize } from './caseSizes.ts';
import { takes, units, type RowFormat, type ShallowFormat } from './rowFormat.ts';
import { threeUOnly, twinOf, withoutRow, withRow, withShallowRowsOf } from './rowStack.ts';
import {
  bodyOf,
  CASES,
  DOEPFER_CASE,
  LAKE_BUILT,
  OWN_CASE,
  type LibraryCase,
  type MakersFacts,
} from './libraryCases.ts';

/** A project in another case, and the modules that went to the desk for it. */
export type Recased = { project: Project; toDesk: readonly string[] };

/** Which case of the library this is, in whatever size. */
export const entryOf = (value: Case): LibraryCase | undefined => CASES.find(entry => entry.holds(value));

/** The size the case has, where it can be chosen: of its 3U rows. */
export const sizeOf = (value: Case): CaseSize | undefined => entryOf(value)?.sizing.sizeOf(value);

/** Whether it has 1U rows that its maker doesn't build, and so is the user's own. */
export function isOwn(value: Case): boolean {
  const entry = entryOf(value);
  return !!entry && !entry.builds1U && value.rows.some(row => row.format);
}

/** What is said before a maker's case gets a 1U row, where the maker builds none. */
export function ownLine(value: Case): string | null {
  const entry = entryOf(value);
  return entry && !entry.builds1U && !isOwn(value) ? `${entry.maker} builds none. Becomes your own case.` : null;
}

/** What the maker says about a case of this size; nothing about one that is the user's own. */
export const makersFacts = (value: Case): MakersFacts =>
  isOwn(value) ? {} : (entryOf(value)?.makes(sizeOf(value)!) ?? {});

/** What a maker says about a case: its name and finish at any size, its figures only at a size the maker builds. */
export type MakersWord = { manufacturer: string; finish?: string; build?: CaseSpecification };

/** The rack keeps all of this, whatever its size; what holds at the size it has is read from it. */
export function makersWord(value: Case): MakersWord | undefined {
  const { specification } = value;
  if (!specification || isOwn(value)) return undefined;
  const { manufacturer, finish } = specification;
  return { manufacturer, finish, ...((!sizeOf(value) || makersFacts(value).model) && { build: specification }) };
}

/**
 * The maker's word on the case as it is after a change: its limits follow the size, while figures the user has given
 * stay. While it has rows its maker doesn't build it is the user's own, under its own name if it has one; what the rack
 * keeps of the maker stays with it unread.
 */
function asMade(entry: LibraryCase, before: Case, after: Case): Case {
  let made = after;
  if (equalValue(before.limits, makersFacts(before).limits)) {
    const { limits: _, ...rest } = after,
      { limits } = makersFacts(after);
    made = { ...rest, ...(limits && { limits }) };
  }
  if (isOwn(made)) return { ...made, body: entry.body, name: made.name === entry.name ? OWN_CASE : made.name };
  if (made.name !== OWN_CASE) return made;
  const { specification = entry.specification } = made;
  return { ...made, name: entry.name, ...(specification && { specification }) };
}

/**
 * A row that comes back at the height, or in the bank, where `earlier` had one that is gone since, is that row again, so
 * that trying a size or a row and going back costs nothing.
 */
function revived(value: Case, shaped: Case, earlier: Case): Case {
  const used = new Set(shaped.rows.map(row => row.id)),
    known = new Set(value.rows.map(row => row.id));
  const slot = (row: Row, all: readonly Row[]) =>
    all.filter(item => item.bankId === row.bankId && item.offsetMm > row.offsetMm).length +
    ` ${row.bankId} ${row.format ?? ''}`;
  const was = new Map(earlier.rows.map(row => [slot(row, earlier.rows), row.id]));
  const rows = shaped.rows.map(row => {
    const old = known.has(row.id) ? undefined : was.get(slot(row, shaped.rows));
    return old === undefined || used.has(old) ? row : { ...row, id: old };
  });
  return { ...shaped, rows };
}

/** The case at another size. Only a case of the library has other sizes; its 1U rows stay in it. */
export function sizedCase(value: Case, size: CaseSize, earlier: Case = value): Case {
  const entry = entryOf(value);
  if (!entry) return value;
  const { sizing } = entry,
    shaped = withShallowRowsOf(sizing.resized(threeUOnly(value, sizing), size), sizing, value);
  const before = entryOf(earlier) === entry ? earlier : entry.taking(earlier);
  return asMade(entry, value, revived(value, shaped, before));
}

/** The case that is this wide and otherwise holds what this one does: itself where its maker builds that wide. */
export function widened(value: Case, hp: number): Case {
  const own = entryOf(value),
    entry = own && hp <= own.sizing.range.hp.max ? own : DOEPFER_CASE,
    other = otherCase(value, entry);
  return sizedCase(other, { ...entry.sizing.sizeOf(other)!, hp }, value);
}

/** As many 1U rows as the upright part takes. */
const MOST_SHALLOW = 4;

/** Whether the upright part takes another row of this format. */
export function takesRow(value: Case, format: RowFormat): boolean {
  const entry = entryOf(value),
    size = entry?.sizing.sizeOf(value);
  if (!entry || !size) return false;
  return format
    ? uprightRows(value).filter(row => row.format).length < MOST_SHALLOW
    : size.rows < entry.sizing.range.rows.max;
}

/** Whether this upright row can go: any 1U row, and a 3U row while the case can be smaller. */
export function losesRow(value: Case, rowId: string): boolean {
  const entry = entryOf(value),
    size = entry?.sizing.sizeOf(value),
    row = uprightRows(value).find(item => item.id === rowId);
  return !!entry && !!size && !!row && (!!row.format || size.rows > entry.sizing.range.rows.min);
}

/** The case with a new row before the upright one at index `at`, counted from the top. */
export function caseWithRow(
  value: Case,
  at: number,
  format: RowFormat,
  { id = newRowId(), twinId, earlier = value }: { id?: string; twinId?: string; earlier?: Case } = {},
): Case {
  const entry = entryOf(value);
  if (!entry || !takesRow(value, format)) return value;
  const row: Row = {
    id,
    bankId: '',
    label: format ? '1U' : '',
    capacityHp: widestHp({ rows: uprightRows(value) }),
    pitchMm: format ? SHALLOW_PITCH_MM : PITCH_MM,
    offsetMm: 0,
    ...(format && { format }),
  };
  return asMade(entry, value, revived(value, withRow(value, entry.sizing, at, row, twinId), earlier));
}

/** The case without this upright row. The rows above move down. */
export function caseWithoutRow(value: Case, rowId: string): Case {
  const entry = entryOf(value);
  if (!entry || !losesRow(value, rowId)) return value;
  return asMade(entry, value, withoutRow(value, entry.sizing, rowId));
}

/** The case with its 1U row, and the one of the other half that goes with it, built for the other kind of 1U. */
export function caseWithFormat(value: Case, rowId: string, format: ShallowFormat): Case {
  const entry = entryOf(value);
  if (!entry) return value;
  const changed = new Set([rowId, twinOf(value, entry.sizing, rowId)?.id]);
  return { ...value, rows: value.rows.map(row => (changed.has(row.id) ? { ...row, format } : row)) };
}

/** The case as its maker builds it, without 1U rows. */
export function asBuilt(value: Case): Case {
  const entry = entryOf(value);
  return entry ? asMade(entry, value, threeUOnly(value, entry.sizing)) : value;
}

/** Each kind of case has its own limits. Those of the one that is left are kept for the way back. */
function swappedLimits({ limits, otherLimits }: Case, stated?: Case['limits']): Pick<Case, 'limits' | 'otherLimits'> {
  const next = otherLimits ?? stated;
  return { ...(next && { limits: next }), ...(limits && { otherLimits: limits }) };
}

/** Another case of the library, holding what this one does as far as it can. */
export function otherCase(value: Case, entry: LibraryCase): Case {
  const from = entryOf(value);
  if (from === entry) return value;
  const next = entry.taking(from ? threeUOnly(value, from.sizing) : value),
    made = { ...next, ...swappedLimits(value, entry.makes(entry.sizing.sizeOf(next)!).limits) };
  if (!from) return made;
  return asMade(entry, made, withShallowRowsOf(made, entry.sizing, value, from.sizing));
}

/** A kind of case as it is offered for a new rack: empty, under the kind's name and with what its maker says. */
export function newCase(entry: LibraryCase, size: Pick<CaseSize, 'hp' | 'rows'> = entry.usual): Case {
  const taken = entry.taking({ ...LAKE_BUILT, placements: [], sourceNotes: [] }),
    { limits: _, ...made } = sizedCase(taken, { ...entry.sizing.sizeOf(taken)!, ...size }),
    { limits } = makersFacts(made);
  return { ...made, ...(limits && { limits }) };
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
        (definition.panelHeightMm > after.pitchMm && after.pitchMm < before.pitchMm) ||
        (after.format !== before.format && !takes(after, definition)))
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

/** How high a case is, as '7U', or '7U + 7U' for one of two halves. */
export function heightWords(value: Case): string {
  const mirrored = entryOf(value)?.sizing.mirrorBank,
    other = value.rows.filter(row => row.bankId === mirrored),
    rest = value.rows.filter(row => row.bankId !== mirrored);
  return [rest, other].flatMap(rows => (rows.length ? `${units(rows)}U` : [])).join(' + ');
}

/** A case in a few words, as a change to it is named. */
export function caseWords(value: Case): string {
  const entry = entryOf(value),
    size = entry?.sizing.sizeOf(value);
  if (!entry || !size) return value.name;
  const deep = size.depth === undefined ? '' : `, ${size.depth} mm deep`,
    lean = size.angle ?? (size.tilt || undefined),
    angle = lean === undefined ? '' : `, ${lean}°`;
  // Rows alone don't say how high a case with 1U rows is.
  const shallow = value.rows.some(row => row.format),
    name = isOwn(value) ? OWN_CASE : entry.name;
  return `${name}, ${size.hp} HP, ${shallow ? heightWords(value) : rowsWords(size)}${deep}${angle}`;
}

/** The same kind of case, banks and rows. */
export const sameCase = (a: Case, b: Case): boolean =>
  bodyOf(a) === bodyOf(b) && JSON.stringify([a.banks, a.rows]) === JSON.stringify([b.banks, b.rows]);

/** How large a case is to look at, whatever its rows are called. */
export const shapeOf = ({ banks, rows }: Case): string =>
  JSON.stringify([
    banks,
    rows.map(({ bankId, capacityHp, offsetMm, pitchMm, format }) => [bankId, capacityHp, offsetMm, pitchMm, format]),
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

/** What a new rack in this case is called until somebody names it: kind, height and width. */
export function caseName(value: Case): string {
  const entry = entryOf(value);
  return entry ? `${entry.name} ${heightWords(value)} ${sizeOf(value)!.hp} HP` : value.name;
}
