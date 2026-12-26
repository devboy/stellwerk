import type { Control, Port } from '../generated/contracts.ts';
import { isIndependentPhysicalControl, resolveControlPhysicalSite } from '../hardware/physicalControlBinding.ts';
import type { CatalogDraft } from './draftMerge.ts';

// The jacks and controls of a module as they are edited: its anchors, the places on the panel.

export type AnchorKind = 'port' | 'control';
export type AnchorSelection = { kind: AnchorKind; id: string };

export const anchorsOf = (draft: CatalogDraft, kind: AnchorKind): readonly (Port | Control)[] =>
  kind === 'port' ? draft.ports : draft.controls;

/** Where each control is on the panel: itself, or the control that a bound one shares. Null if the binding leads nowhere. */
export const physicalSites = (controls: readonly Control[]) =>
  new Map<string, Control | null>(
    controls.map(control => [
      control.id,
      isIndependentPhysicalControl(control) ? control : resolveControlPhysicalSite(controls, control.id),
    ]),
  );

export function unresolvedBindings(controls: readonly Control[]): Control[] {
  const sites = physicalSites(controls);
  return controls.filter(control => control.physicalBinding && !sites.get(control.id));
}

/** Every place on the panel once: the jacks, and the controls that others may be bound to. */
export const panelSites = (draft: CatalogDraft): (Port | Control)[] => [
  ...draft.ports,
  ...new Map(
    [...physicalSites(draft.controls).values()].flatMap(site => (site ? [[site.id, site] as const] : [])),
  ).values(),
];

/** Changes one anchor. A control that shares the place of this one moves with it. */
export function patchAnchor(
  draft: CatalogDraft,
  { kind, id }: AnchorSelection,
  fields: Partial<Port> | Partial<Control>,
): CatalogDraft {
  if (kind === 'port')
    return {
      ...draft,
      ports: draft.ports.map(port => (port.id === id ? { ...port, ...(fields as Partial<Port>) } : port)),
    };
  const changed = fields as Partial<Control>;
  return {
    ...draft,
    controls: draft.controls.map(control => {
      if (control.id === id) return { ...control, ...changed };
      if (control.physicalBinding?.actuatorControlId === id)
        return { ...control, xMm: changed.xMm ?? control.xMm, yMm: changed.yMm ?? control.yMm };
      return control;
    }),
  };
}
