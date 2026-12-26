import lake from '../../../data/library/cases/case-from-lake/15u-portable/case.json' with { type: 'json' };
import builds from '../../../data/library/cases/doepfer/a-100-suitcase/builds.json' with { type: 'json' };
import doepfer from '../../../data/library/cases/doepfer/a-100-suitcase/case.json' with { type: 'json' };
import fold from '../../../data/library/cases/generic/folding/case.json' with { type: 'json' };
import skiff from '../../../data/library/cases/generic/skiff/case.json' with { type: 'json' };
import type { Case, CaseSpecification } from '../generated/contracts.ts';
import { newRowId, sameSize, type CaseSize, type CaseSizing } from './caseSizes.ts';
import { foldCase, foldSizing } from './foldCase.ts';
import { lakeSizing } from './lakeCase.ts';
import { skiffCase, skiffSizing } from './skiffCase.ts';
import { travelCase, travelSizing, type TravelSize } from './travelCase.ts';

export type CaseBody = NonNullable<Case['body']>;
export const bodyOf = (value: Case): CaseBody => value.body ?? 'lake';

/** What the maker says about one size: its name for it, and what the case then takes. */
export type MakersFacts = Partial<Pick<Case, 'limits'>> & { model?: string };

export type LibraryCase = {
  name: string;
  /** What it is for, in one line of plain words. */
  purpose: string;
  /** The size a new rack of this kind starts with. */
  usual: Pick<CaseSize, 'hp' | 'rows'>;
  body: CaseBody;
  geometryConfidence: string;
  sizing: CaseSizing;
  /** Whether it is built with 1U rows. One that isn't and has some is the user's own. */
  builds1U: boolean;
  /** Who builds it, where someone does. */
  maker?: string;
  /** What the rack keeps of its maker. */
  specification?: CaseSpecification;
  /** Whether a rack's case is this one, at whatever size. */
  holds(value: Case): boolean;
  /** This case for a rack that has another one, of a size that holds the same. */
  taking(value: Case): Case;
  makes(size: CaseSize): MakersFacts;
  /** Whether a rack of this many 3U rows and this width, from somewhere else, is most likely in a case like this. */
  suits?(rows: number, widestHp: number): boolean;
};

export const DOEPFER_CASE: LibraryCase = {
  name: doepfer.name,
  purpose: 'Upright in a suitcase with a lid, to carry.',
  usual: { hp: 84, rows: 2 },
  body: 'travel',
  geometryConfidence: doepfer.geometryConfidence,
  sizing: travelSizing,
  builds1U: false,
  maker: 'Doepfer',
  holds: value => bodyOf(value) === 'travel',
  taking: value => ({
    body: 'travel',
    name: doepfer.name,
    placements: value.placements,
    sourceNotes: value.sourceNotes,
    geometryConfidence: doepfer.geometryConfidence,
    ...travelCase(travelSizing.like(value) as TravelSize, value),
  }),
  makes(size) {
    const build = builds.find(candidate => sameSize(candidate, size));
    return build ? { model: build.model, limits: build.limits } : {};
  },
};

export const FOLD_CASE: LibraryCase = {
  name: fold.name,
  purpose: 'Two halves: opens to play, folds shut.',
  usual: { hp: 104, rows: 2 },
  body: 'fold',
  geometryConfidence: fold.geometryConfidence,
  sizing: foldSizing,
  builds1U: true,
  holds: value => value.body === 'fold',
  taking: value => ({
    body: 'fold',
    name: fold.name,
    placements: value.placements,
    sourceNotes: value.sourceNotes,
    geometryConfidence: fold.geometryConfidence,
    ...foldCase(foldSizing.like(value), value),
  }),
  // No maker: what its supplies give and how deep it is are the user's to say.
  makes: () => ({}),
  suits: rows => rows === 4,
};

export const SKIFF_CASE: LibraryCase = {
  name: skiff.name,
  purpose: 'One or two rows, low, lies flat.',
  usual: { hp: 104, rows: 1 },
  body: 'skiff',
  geometryConfidence: skiff.geometryConfidence,
  sizing: skiffSizing,
  builds1U: true,
  holds: value => value.body === 'skiff',
  taking: value => ({
    body: 'skiff',
    name: skiff.name,
    placements: value.placements,
    sourceNotes: value.sourceNotes,
    geometryConfidence: skiff.geometryConfidence,
    ...skiffCase(skiffSizing.like(value), value),
  }),
  makes: () => ({}),
  suits: (rows, widestHp) => rows <= 2 && widestHp <= 104,
};

/** The case as its maker builds it: its own width and rows. */
export const LAKE_BUILT: Case = { ...(lake as Case), body: 'lake' };
const sizing = lakeSizing(LAKE_BUILT);
/** The room behind the panels is the same in every size the maker builds; the supplies are not. */
const { supplyMa: _, supplySource: __, ...anySize } = LAKE_BUILT.limits!;

export const LAKE_CASE: LibraryCase = {
  name: LAKE_BUILT.name,
  purpose: 'Tall: rows stand, lean and lie. For big systems.',
  usual: sizing.sizeOf(LAKE_BUILT)!,
  body: 'lake',
  geometryConfidence: LAKE_BUILT.geometryConfidence,
  sizing,
  builds1U: false,
  maker: LAKE_BUILT.name,
  specification: LAKE_BUILT.specification!,
  // Racks saved before the entry said `body` name its maker.
  holds: value => value.body === 'lake' || value.specification?.manufacturer === LAKE_BUILT.specification!.manufacturer,
  taking(value) {
    const shaped = sizing.resized(LAKE_BUILT, sizing.like(value)),
      taken = new Set(value.rows.slice(0, shaped.rows.length).map(row => row.id));
    return {
      ...shaped,
      // Each row goes on in the row of the same number, counted from the top.
      rows: shaped.rows.map((row, index) => ({
        ...row,
        id: value.rows[index]?.id ?? (taken.has(row.id) ? newRowId() : row.id),
      })),
      placements: value.placements,
      specification: LAKE_BUILT.specification!,
      sourceNotes: value.sourceNotes.length ? value.sourceNotes : LAKE_BUILT.sourceNotes,
    };
  },
  makes(size) {
    return sameSize(size, sizing.sizeOf(LAKE_BUILT))
      ? { model: LAKE_BUILT.specification!.model, limits: LAKE_BUILT.limits }
      : { limits: anySize };
  },
};

/** What a case is called once it has rows its maker doesn't build. */
export const OWN_CASE = 'Own case';

/** The cases to choose from, in the order they are offered. */
export const CASES: readonly LibraryCase[] = [DOEPFER_CASE, LAKE_CASE, FOLD_CASE, SKIFF_CASE];
