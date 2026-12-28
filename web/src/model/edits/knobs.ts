/** Noting where a knob, fader or switch stands, on a module or on a device, or forgetting it. */
import type { Control } from '../../generated/contracts.ts';
import { gearControls } from '../../hardware/gearFace.ts';
import { setControlValue } from '../commands.ts';
import { validateControlValue } from '../controlValueValidation.ts';
import { positioningOf, type Position } from '../knobPosition.ts';
import { controlDisplayLabel } from '../libraryDraft.ts';
import { indexProject } from '../projectIndex.ts';
import { deskThings, missingModule, rackOfModule } from './desk.ts';
import type { ParamsOf, Refusal } from './list.ts';
import type { Planned, Snapshot } from './plan.ts';
import { noGear, noThing, refuse } from './words.ts';

/** Why this control cannot stand there, or null: what the server takes, narrowed to what a hand can set. */
function valueProblem(control: Control, value: Position): string | null {
  const positioning = positioningOf(control);
  if (!positioning) return `The ${control.label} has no position to note`;
  const problem = validateControlValue(control, value);
  if (problem) return problem;
  if (positioning.kind === 'steps')
    return positioning.values.includes(value) ? null : 'Value is not one of the options';
  return typeof value === 'number' && value >= positioning.low && value <= positioning.high
    ? null
    : 'Value is outside its range';
}

type On = ParamsOf<'forget_knob'>;

const noControl = (id: string, model: string) => refuse(`There is no control "${id}" on the ${model}`);

function turned(on: On, value: Position | undefined, snapshot: Snapshot): Planned | Refusal {
  return on.instance !== undefined
    ? onModule(on.instance, on.control, value, snapshot)
    : onGear(on.thing!, on.control, value, snapshot);
}

function onModule(instance: string, id: string, value: Position | undefined, snapshot: Snapshot): Planned | Refusal {
  const rack = rackOfModule(snapshot, instance);
  if (!rack) return missingModule(snapshot, instance);
  const definition = indexProject(rack.project).definitionOf(instance),
    control = definition?.controls.find(item => item.id === id);
  if (!control) return noControl(id, definition?.model ?? 'module');
  const problem = value === undefined ? null : valueProblem(control, value);
  if (problem) return refuse(problem);
  const next = setControlValue(rack.project, instance, id, value);
  return { racks: new Map(next === rack.project ? [] : [[rack.id, next]]), ops: [], lead: new Set([instance]) };
}

function onGear(thing: string, id: string, value: Position | undefined, snapshot: Snapshot): Planned | Refusal {
  const found = deskThings(snapshot).find(item => item.id === thing);
  if (!found) return noThing(thing);
  if (!found.gear) return refuse('A rack has no controls of its own; name the module');
  const device = snapshot.gear.get(found.gear);
  if (!device) return noGear(found.gear);
  const controls = gearControls(device),
    control = controls.find(item => item.id === id);
  if (!control) return noControl(id, device.model);
  const problem = value === undefined ? null : valueProblem(control, value);
  if (problem) return refuse(problem);
  if (found.values?.[id] === value) return { racks: new Map(), ops: [] };
  return {
    racks: new Map(),
    ops: [{ set: { thing, ...(value === undefined ? { forget: [id] } : { values: { [id]: value } }) } }],
    title: `Set ${device.model} ${controlDisplayLabel(controls, control)}`,
  };
}

export const setKnob = (params: ParamsOf<'set_knob'>, snapshot: Snapshot) => turned(params, params.value, snapshot);
export const forgetKnob = (params: ParamsOf<'forget_knob'>, snapshot: Snapshot) => turned(params, undefined, snapshot);
