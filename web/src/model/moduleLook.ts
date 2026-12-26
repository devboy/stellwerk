import type { Control, ControlLook, Definition, Port, PortLook, Variant } from '../generated/contracts.ts';

/** How a module looks with one of its faceplates. The counterpart of `Definition.Shown` in Go; views get it from `indexProject`. */

/** The faceplate of this id, else the default one. */
export function panelOf({ variants, defaultVariant }: Definition, variant: string | undefined): Variant | undefined {
  return variants?.find(({ id }) => id === variant) ?? variants?.find(({ id }) => id === defaultVariant);
}

/** The faceplates there are to choose between; none where a module has only one look. */
export function panelChoices({ variants }: Definition): readonly Variant[] {
  return variants && variants.length > 1 ? variants : [];
}

export type PanelOption = {
  id: string;
  name: string;
  /** The module with it on. */ look: Definition;
  on: boolean;
  /** What a module keeps for it. */ kept: string | undefined;
};

/** The faceplates of a module, given as the library has it, with the one it has marked. */
export function panelOptions(definition: Definition, variant: string | undefined): PanelOption[] {
  const on = panelOf(definition, variant)?.id;
  return panelChoices(definition).map(({ id, name }) => ({
    id,
    name,
    look: withPanel(definition, id),
    on: id === on,
    kept: panelKept(definition, id),
  }));
}

/** What to keep on a module for this faceplate: nothing for the default one. */
export function panelKept(definition: Definition, variant: string | undefined): string | undefined {
  const chosen = panelOf(definition, variant)?.id;
  return chosen === definition.defaultVariant ? undefined : chosen;
}

const looks = new WeakMap<Definition, Map<Variant, Definition>>();
const drawn = new WeakMap<Definition, Definition>();

/** Whether its user gave the module a picture, on any of its faceplates. */
export const hasAddedPicture = ({ panelAsset, variants }: Definition): boolean =>
  !!panelAsset || !!variants?.some(variant => variant.panelAsset);

/** The module as the library shows it, without the pictures its user added. The same module gives the same object. */
export function withoutAddedPictures(definition: Definition): Definition {
  if (!hasAddedPicture(definition)) return definition;
  let plain = drawn.get(definition);
  if (!plain) {
    const { panelAsset: _, variants, ...rest } = definition;
    plain = { ...rest, ...(variants ? { variants: variants.map(({ panelAsset: __, ...variant }) => variant) } : {}) };
    drawn.set(definition, plain);
  }
  return plain;
}

const named = (look: object) =>
  Object.fromEntries(Object.entries(look).filter(([, value]) => value !== undefined && value !== ''));

function lookAnchor(anchor: Port, look: PortLook | undefined): Port;
function lookAnchor(anchor: Control, look: ControlLook | undefined): Control;
function lookAnchor(anchor: Port | Control, look: PortLook | ControlLook | undefined): Port | Control {
  if (!look) return anchor;
  const { skirt, ...own } = look as ControlLook,
    shown = { ...anchor, ...named(own) };
  // What a faceplate says about a skirt goes over the module's; one without a skirt gets the faceplate's.
  if (skirt) return { ...shown, skirt: { ...(anchor as Control).skirt, ...named(skirt) } as Control['skirt'] };
  return shown;
}

/**
 * The module with this faceplate on it; its `variant` is the panel's name and its `defaultVariant` the panel's id. The
 * same module and faceplate give the same object, so views may hold on to it.
 */
export function withPanel(definition: Definition, variant: string | undefined): Definition {
  const chosen = panelOf(definition, variant);
  if (!chosen) return definition;
  let known = looks.get(definition);
  if (!known) looks.set(definition, (known = new Map()));
  let look = known.get(chosen);
  if (!look) {
    look = {
      ...definition,
      variant: chosen.name,
      defaultVariant: chosen.id,
      finish: chosen.finish || definition.finish,
      ...(chosen.panelAsset ? { panelAsset: chosen.panelAsset } : {}),
      screws: chosen.screws ?? definition.screws,
      screens: chosen.screens ?? definition.screens,
      screwColor: chosen.screwColor || definition.screwColor,
      ports: chosen.ports ? definition.ports.map(port => lookAnchor(port, chosen.ports![port.id])) : definition.ports,
      controls: chosen.controls
        ? definition.controls.map(control => lookAnchor(control, chosen.controls![control.id]))
        : definition.controls,
    };
    known.set(chosen, look);
  }
  return look;
}
