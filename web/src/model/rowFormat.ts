import { SHALLOW_FORMATS, type Definition, type Row } from '../generated/contracts.ts';

// A row takes panels of one height: 3U, or one of the two kinds of 1U, which don't fit each other's rows.

/** Missing for 3U, as on a row. */
export type RowFormat = Row['format'];
export type ShallowFormat = NonNullable<RowFormat>;

export const SHALLOW = Object.keys(SHALLOW_FORMATS) as ShallowFormat[];
/** A new 1U row is this one; most cases that have 1U are built for it. */
export const DEFAULT_SHALLOW: ShallowFormat = '1u-intellijel';

/** The kind of row a module goes into. Its panel height says it, as in the core. */
export const formatOf = ({ panelHeightMm }: Pick<Definition, 'panelHeightMm'>): RowFormat =>
  SHALLOW.find(format => Math.abs(SHALLOW_FORMATS[format].panelHeightMm - panelHeightMm) < 0.5);

export const formatName = (format: RowFormat) => (format ? SHALLOW_FORMATS[format].name : '3U');

export const takes = (row: Pick<Row, 'format'>, definition: Pick<Definition, 'panelHeightMm'>) =>
  row.format === formatOf(definition);

/** How high the panels of a row of this format are. */
export const panelHeightOf = (format: RowFormat) => (format ? SHALLOW_FORMATS[format].panelHeightMm : 128.5);

export const units = (rows: readonly Pick<Row, 'format'>[]) =>
  rows.reduce((sum, { format }) => sum + (format ? 1 : 3), 0);
