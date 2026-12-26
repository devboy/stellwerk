import type { Definition, Variant } from '../generated/contracts.ts';
import { panelOf, withPanel } from '../model/moduleLook.ts';

export type Panels = Pick<Definition, 'variants' | 'defaultVariant'>;

const edited = new WeakMap<Definition, Definition>();

/**
 * A module as the editor takes it: what its default panel looks like is written on the module itself, so that editing
 * the module edits that panel. The other panels say only where they differ.
 */
export function editable(definition: Definition): Definition {
  if (!panelOf(definition, undefined)) return definition;
  let result = edited.get(definition);
  if (!result) {
    result = {
      ...withPanel(definition, undefined),
      variant: definition.variant,
      variants: definition.variants!.map(panel =>
        panel.id === definition.defaultVariant
          ? { id: panel.id, name: panel.name, ...(panel.panelMaker ? { panelMaker: panel.panelMaker } : {}) }
          : panel,
      ),
    };
    edited.set(definition, result);
  }
  return result;
}

function freeId(panels: readonly Variant[]): string {
  let n = panels.length + 1;
  while (panels.some(({ id }) => id === `panel-${n}`)) n++;
  return `panel-${n}`;
}

/** One more panel. A module that had one look so far gets that one as its default, under the name it already has. */
export function addPanel({ variants = [], defaultVariant }: Panels, looksLike: string): Panels {
  const known = variants.length ? variants : [{ id: 'standard', name: looksLike || 'Standard' }];
  return {
    variants: [...known, { id: freeId(known), name: `Panel ${known.length + 1}` }],
    defaultVariant: defaultVariant || known[0]!.id,
  };
}

export const changePanel = (
  { variants = [], defaultVariant }: Panels,
  id: string,
  change: Partial<Variant>,
): Panels => ({ variants: variants.map(panel => (panel.id === id ? { ...panel, ...change } : panel)), defaultVariant });

/** A module with a single panel left has no panels to speak of. */
export function removePanel({ variants = [], defaultVariant }: Panels, id: string): Panels {
  const left = variants.filter(panel => panel.id !== id);
  return left.length > 1 ? { variants: left, defaultVariant } : { variants: undefined, defaultVariant: undefined };
}

/** What a module with these jacks and controls can be saved with: no panel speaks of one that was removed, and each has a name. */
export function panelsToSave(
  { variants, defaultVariant }: Panels,
  { ports, controls }: Pick<Definition, 'ports' | 'controls'>,
): Panels {
  const only = <Look>(looks: Record<string, Look> | undefined, anchors: readonly { id: string }[]) =>
    looks && Object.fromEntries(Object.entries(looks).filter(([id]) => anchors.some(anchor => anchor.id === id)));
  return {
    defaultVariant,
    variants: variants?.map((panel, index) => ({
      ...panel,
      name: panel.name.trim() || `Panel ${index + 1}`,
      ports: only(panel.ports, ports),
      controls: only(panel.controls, controls),
    })),
  };
}
