import type { Bank, Case, Row } from '../generated/contracts';

type Shape = Pick<Case, 'name' | 'banks' | 'rows' | 'sourceNotes' | 'geometryConfidence' | 'specification' | 'limits'>;
/** A value changed both in the form and in the case meanwhile. */
export type GeometryConflict = { path: string; base: unknown; local: unknown; incoming: unknown };
type Reconciliation = { draft: Shape; conflicts: GeometryConflict[] };

function shape(value: Case): Shape {
  const { name, banks, rows, sourceNotes, geometryConfidence, specification, limits } = value;
  return { name, banks, rows, sourceNotes, geometryConfidence, specification, limits };
}

function entityFields<T extends { id: string }>(
  kind: 'banks' | 'rows',
  base: T[],
  local: T[],
  incoming: T[],
  merge: (b: T | undefined, l: T | undefined, i: T | undefined, path: string) => T | undefined,
): T[] {
  const ids = [...new Set([...base, ...local, ...incoming].map(item => item.id))];
  return ids.flatMap(id => {
    const b = base.find(item => item.id === id),
      l = local.find(item => item.id === id),
      i = incoming.find(item => item.id === id);
    const result = merge(b, l, i, `${kind}.${id}`);
    return result ? [result] : [];
  });
}

function equalValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => equalValue(item, right[index]))
    );
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftKeys = Object.keys(left),
      rightKeys = Object.keys(right);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every(
        key =>
          Object.hasOwn(right, key) &&
          equalValue((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
      )
    );
  }
  return false;
}

function reconcileValue(
  base: unknown,
  local: unknown,
  incoming: unknown,
  path: string,
  conflicts: GeometryConflict[],
): unknown {
  if (equalValue(local, base)) return incoming;
  if (equalValue(incoming, base) || equalValue(incoming, local)) return local;
  conflicts.push({ path, base, local, incoming });
  return local;
}

function reconcileEntity<T extends { id: string }>(
  base: T | undefined,
  local: T | undefined,
  incoming: T | undefined,
  path: string,
  conflicts: GeometryConflict[],
): T | undefined {
  const result: Record<string, unknown> = { ...(incoming ?? {}) };
  const keys = new Set<keyof T>([
    ...(Object.keys(base ?? {}) as (keyof T)[]),
    ...(Object.keys(local ?? {}) as (keyof T)[]),
    ...(Object.keys(incoming ?? {}) as (keyof T)[]),
  ]);
  for (const key of keys) {
    const value = reconcileValue(base?.[key], local?.[key], incoming?.[key], `${path}.${String(key)}`, conflicts);
    if (value === undefined) delete result[String(key)];
    else result[String(key)] = value;
  }
  return Object.keys(result).length ? (result as T) : undefined;
}

export function reconcileGeometryDraft(baseCase: Case, localCase: Case, incomingCase: Case): Reconciliation {
  const base = shape(baseCase),
    local = shape(localCase),
    incoming = shape(incomingCase);
  const conflicts: GeometryConflict[] = [];
  const result: Shape = { ...incoming };
  for (const key of ['name', 'geometryConfidence', 'sourceNotes', 'specification', 'limits'] as const) {
    result[key] = reconcileValue(base[key], local[key], incoming[key], key, conflicts) as never;
  }
  result.banks = entityFields<Bank>('banks', base.banks, local.banks, incoming.banks, (b, l, i, path) =>
    reconcileEntity(b, l, i, path, conflicts),
  );
  result.rows = entityFields<Row>('rows', base.rows, local.rows, incoming.rows, (b, l, i, path) =>
    reconcileEntity(b, l, i, path, conflicts),
  );
  return { draft: result, conflicts };
}

export function geometryDraftIsDirty(base: Case, draft: Case): boolean {
  return !equalValue(shape(base), shape(draft));
}

export function retainGeometryConflicts(previous: GeometryConflict[], next: GeometryConflict[]): GeometryConflict[] {
  const byPath = new Map(previous.map(conflict => [conflict.path, conflict]));
  for (const conflict of next) byPath.set(conflict.path, conflict);
  return [...byPath.values()];
}

const distinct = (items: readonly { id: string }[]) =>
  items.every(({ id }) => id.trim()) && new Set(items.map(({ id }) => id)).size === items.length;

/** Why the case cannot be saved as it is, or null. */
export function geometryProblem({ name, geometryConfidence, banks, rows }: Case): string | null {
  const named =
    name.trim() &&
    geometryConfidence.trim() &&
    banks.every(bank => bank.label.trim()) &&
    rows.every(row => row.label.trim());
  const banksValid = banks.every(
    bank =>
      bank.wallDepthMm > 0 && [bank.tiltDeg, bank.xMm, bank.yMm, bank.zMm, bank.wallDepthMm].every(Number.isFinite),
  );
  const rowsValid = rows.every(
    row =>
      banks.some(bank => bank.id === row.bankId) &&
      row.capacityHp > 0 &&
      row.pitchMm > 0 &&
      [row.capacityHp, row.pitchMm, row.offsetMm].every(Number.isFinite),
  );
  return named && distinct(banks) && distinct(rows) && banksValid && rowsValid
    ? null
    : 'Fill in the names and how sure you are, and give every section and row sizes above zero.';
}

export function withFreshGeometryPlacements(draft: Case, fresh: Case): Case {
  return { ...fresh, ...shape(draft), placements: fresh.placements };
}
