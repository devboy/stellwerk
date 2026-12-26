import type { Control, Definition, Port } from '../generated/contracts';

export type CatalogDraft = Pick<Definition, 'manufacturer' | 'model' | 'variant' | 'hp' | 'panelHeightMm'> & {
  annotationStatus: string;
  does?: Definition['does'];
  depthMm: number | '';
  passive: boolean;
  power?: Definition['power'];
  powerSource?: Definition['powerSource'];
  ports: Port[];
  controls: Control[];
  panelAsset?: Definition['panelAsset'];
  panelSource: Definition['sources'][number];
  screens?: Definition['screens'];
  screws?: Definition['screws'];
  variants?: Definition['variants'];
  defaultVariant?: Definition['defaultVariant'];
};
export type DraftConflict = { path: string; base: unknown; draft: unknown; incoming: unknown };

export const toCatalogDraft = (definition: Definition): CatalogDraft => ({
  manufacturer: definition.manufacturer,
  model: definition.model,
  variant: definition.variant,
  does: definition.does,
  hp: definition.hp,
  panelHeightMm: definition.panelHeightMm,
  depthMm: definition.depthMm ?? '',
  passive: !!definition.passive,
  power: definition.power,
  powerSource: definition.powerSource,
  annotationStatus: definition.annotationStatus ?? 'unreviewed',
  ports: definition.ports,
  controls: definition.controls,
  panelAsset: definition.panelAsset,
  panelSource: definition.panelAsset?.source ?? { url: '', label: '' },
  screens: definition.screens,
  screws: definition.screws,
  variants: definition.variants,
  defaultVariant: definition.defaultVariant,
});

export const equalCatalogDraft = (a: CatalogDraft, b: CatalogDraft): boolean => JSON.stringify(a) === JSON.stringify(b);
const equal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const fields: (keyof CatalogDraft)[] = [
  'manufacturer',
  'model',
  'variant',
  'does',
  'hp',
  'panelHeightMm',
  'depthMm',
  'passive',
  'power',
  'powerSource',
  'annotationStatus',
  'panelAsset',
  'panelSource',
  'screens',
  'screws',
  'variants',
  'defaultVariant',
];

function mergeAnchors<T extends Port | Control>(
  kind: 'port' | 'control',
  base: T[],
  draft: T[],
  incoming: T[],
  conflicts: DraftConflict[],
): T[] {
  const baseById = new Map(base.map(item => [item.id, item]));
  const draftById = new Map(draft.map(item => [item.id, item]));
  const incomingById = new Map(incoming.map(item => [item.id, item]));
  const result: T[] = [];
  for (const id of new Set([...baseById.keys(), ...draftById.keys(), ...incomingById.keys()])) {
    const b = baseById.get(id),
      d = draftById.get(id),
      n = incomingById.get(id);
    const path = `${kind}:${id}`;
    if (!b) {
      if (d && n && !equal(d, n)) {
        conflicts.push({ path, base: undefined, draft: d, incoming: n });
        result.push(d);
      } else if (d || n) result.push((d ?? n)!);
      continue;
    }
    if (!d) {
      if (!n) continue;
      if (equal(b, n)) continue;
      conflicts.push({ path, base: b, draft: undefined, incoming: n });
      continue;
    }
    if (!n) {
      if (!equal(b, d)) {
        conflicts.push({ path, base: b, draft: d, incoming: undefined });
        result.push(d);
      }
      continue;
    }
    const merged = { ...n } as T;
    for (const key of new Set([...Object.keys(b), ...Object.keys(d), ...Object.keys(n)])) {
      const bv = (b as Record<string, unknown>)[key],
        dv = (d as Record<string, unknown>)[key],
        nv = (n as Record<string, unknown>)[key];
      if (equal(dv, bv)) continue;
      if (!equal(nv, bv) && !equal(nv, dv))
        conflicts.push({ path: `${path}.${key}`, base: bv, draft: dv, incoming: nv });
      (merged as Record<string, unknown>)[key] = dv;
    }
    result.push(merged);
  }
  return result;
}

export function retainCatalogConflicts(
  previous: DraftConflict[],
  next: DraftConflict[],
): { conflicts: DraftConflict[]; changed: boolean } {
  const byPath = new Map(previous.map(conflict => [conflict.path, conflict]));
  let changed = false;
  for (const conflict of next) {
    const prior = byPath.get(conflict.path);
    if (!prior || !equal(prior.incoming, conflict.incoming) || !equal(prior.draft, conflict.draft)) changed = true;
    byPath.set(conflict.path, conflict);
  }
  return { conflicts: [...byPath.values()], changed };
}

export function mergeCatalogDraft(
  base: CatalogDraft,
  draft: CatalogDraft,
  incoming: CatalogDraft,
): { draft: CatalogDraft; conflicts: DraftConflict[] } {
  const conflicts: DraftConflict[] = [];
  const merged = { ...incoming } as CatalogDraft;
  for (const key of fields) {
    const b = base[key],
      d = draft[key],
      n = incoming[key];
    if (equal(d, b)) continue;
    if (!equal(n, b) && !equal(n, d)) conflicts.push({ path: key, base: b, draft: d, incoming: n });
    (merged as unknown as Record<string, unknown>)[key] = d;
  }
  merged.ports = mergeAnchors('port', base.ports, draft.ports, incoming.ports, conflicts);
  merged.controls = mergeAnchors('control', base.controls, draft.controls, incoming.controls, conflicts);
  return { draft: merged, conflicts };
}
