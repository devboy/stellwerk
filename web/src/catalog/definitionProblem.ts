import { HP_MM, type Control, type Definition, type Project } from '../generated/contracts.ts';
import { validateControlValue, validSweep } from '../model/controlValueValidation.ts';
import { controlDisplayLabel, anchorIdsAreUnique, removalImpact, sourceURLIsSafe } from '../model/libraryDraft.ts';
import { unresolvedBindings } from './anchors.ts';
import type { CatalogDraft } from './draftMerge.ts';
import { inUse } from './inUse.ts';

type Edit = {
  definition: Definition;
  project: Project | undefined;
  /** The module as editing began, and as it is now. */
  before: CatalogDraft;
  draft: CatalogDraft;
  /** The controls as they are to be saved: bound ones where the control they share is. */
  controls: Control[];
};

type Check = (edit: Edit) => string | null;

const unresolved: Check = ({ draft }) => {
  const controls = unresolvedBindings(draft.controls);
  return controls.length
    ? `${controls.map(control => controlDisplayLabel(draft.controls, control)).join(', ')}: the control this shares its spot with is missing.`
    : null;
};

const removedInUse: Check = ({ definition, project, before, draft }) => {
  if (!project) return null;
  const ports = before.ports
    .filter(port => !draft.ports.some(next => next.id === port.id))
    .flatMap(port => removalImpact(project, definition.id, 'port', port.id));
  const controls = before.controls
    .filter(control => !draft.controls.some(next => next.id === control.id))
    .flatMap(control => removalImpact(project, definition.id, 'control', control.id, draft.controls));
  const affected = [...ports, ...controls];
  return affected.length
    ? `A jack or control you removed is still in use (${inUse(affected)}). Take that out first, or duplicate the module and change the copy.`
    : null;
};

const rotarySelectors: Check = ({ definition, project, draft }) => {
  const instances = project?.instances.filter(instance => instance.definitionId === definition.id) ?? [];
  for (const control of draft.controls.filter(control => control.physicalType === 'rotary-selector')) {
    if (
      instances.some(
        ({ values }) => values[control.id] !== undefined && validateControlValue(control, values[control.id]) !== null,
      )
    )
      return `${control.label} is set in your rack to a position this rotary switch would not have. Change that setting first, or build it as something else.`;
    if (validateControlValue(control, control.default ?? control.min) !== null)
      return `The rotary switch ${control.label} needs a lowest, a highest and a step, and no named positions.`;
  }
  return null;
};

const sweeps: Check = ({ draft }) => {
  const control = draft.controls.find(control => !validSweep(control));
  return control
    ? `Give ${control.label} both angles or neither: the first position clockwise before the last, less than a full turn apart.`
    : null;
};

const onPanel: Check = ({ draft }) => {
  const widthMm = draft.hp * HP_MM,
    inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= widthMm && y <= draft.panelHeightMm;
  if (
    draft.screens?.some(
      ({ x, y, width, height }) => !(width > 0 && height > 0 && inside(x, y) && inside(x + width, y + height)),
    )
  )
    return 'Every display needs a width and height and has to lie on the panel.';
  return draft.screws?.some(({ x, y }) => !inside(x, y)) ? 'Every screw has to lie on the panel.' : null;
};

const details: Check = ({ draft, controls }) => {
  const { manufacturer, model, hp, panelHeightMm, depthMm } = draft,
    widthMm = hp * HP_MM;
  const named = manufacturer.trim() && model.trim();
  const sized =
    Number.isFinite(hp) &&
    hp >= 1 &&
    Number.isFinite(panelHeightMm) &&
    panelHeightMm > 0 &&
    (depthMm === '' || (Number.isFinite(depthMm) && depthMm >= 0));
  const placed = [...draft.ports, ...controls].every(
    a => a.id.trim() && a.label.trim() && a.xMm >= 0 && a.yMm >= 0 && a.xMm <= widthMm && a.yMm <= panelHeightMm,
  );
  return named && sized && placed && anchorIdsAreUnique(draft.ports, controls)
    ? null
    : 'Fill in the maker, model and size, and give every jack and control a name and a place on the panel.';
};

const powerSource: Check = ({ draft }) =>
  draft.powerSource && !sourceURLIsSafe(draft.powerSource.url)
    ? 'Give the power figures a web address, or leave both fields empty.'
    : null;

/** In the order they are told. */
const CHECKS = [unresolved, removedInUse, rotarySelectors, sweeps, onPanel, details, powerSource];

/** Why this cannot be saved as it is, in the words for the one editing it, or null. */
export function definitionProblem(edit: Edit): string | null {
  for (const check of CHECKS) {
    const problem = check(edit);
    if (problem) return problem;
  }
  return null;
}
