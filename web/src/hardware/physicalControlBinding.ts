import type { Control } from '../generated/contracts';

export function isIndependentPhysicalControl(control: Pick<Control, 'physicalBinding'>): boolean {
  return control.physicalBinding === undefined;
}

/** Resolves a logical control ID to its one physical actuator without changing editor identity. */
export function resolveControlPhysicalSite(controls: readonly Control[], controlId: string): Control | null {
  const control = controls.find(item => item.id === controlId);
  if (!control) return null;
  const binding = control.physicalBinding;
  if (binding === undefined) return control;
  if (
    !binding ||
    typeof binding.actuatorControlId !== 'string' ||
    typeof binding.modifierControlId !== 'string' ||
    !binding.actuatorControlId ||
    !binding.modifierControlId ||
    binding.actuatorControlId === control.id ||
    binding.modifierControlId === control.id ||
    binding.actuatorControlId === binding.modifierControlId
  )
    return null;

  const actuator = controls.find(item => item.id === binding.actuatorControlId);
  const modifier = controls.find(item => item.id === binding.modifierControlId);
  if (!actuator || !modifier || actuator.physicalBinding !== undefined || modifier.physicalBinding !== undefined)
    return null;
  return actuator;
}
