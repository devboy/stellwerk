import type { Project } from '../generated/contracts.ts';
import { controlKindName } from '../hardware/controlPhysicalType.ts';
import { heldCable } from '../model/cableInHand.ts';
import { describeDrop } from '../model/dropDescription.ts';
import { createNames } from '../model/names.ts';
import { placeName, placeOf } from '../model/place.ts';
import { equalEndpoints, indexProject } from '../model/projectIndex.ts';
import { jackStack } from '../model/stacks.ts';
import type { Workbench } from './api.ts';
import { rackCablesWords } from '../model/cableCount.ts';
import { counted } from '../model/counted.ts';
import { connectionWords } from '../model/commands.ts';

/** What the rack holds, for someone who can't see it. `told` says of its cables what a look at it has to say instead. */
export function rackSummary(project: Project, told?: string): string {
  return `${counted(project.case.placements.length, 'module')} in ${counted(project.case.rows.length, 'row')}, ${told ?? rackCablesWords(project.patch.connections.length)}. Enter selects the first module, the arrow keys go on from there, J goes through its jacks, Escape leaves.`;
}

/** As a sentence of its own: a reason comes with its full stop, a few words come without. */
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/**
 * What is in the hand and where it would land, or else what is selected, in a sentence. `project` is the rack as it is
 * shown, with the modules of the hand in it.
 */
export function spokenState(
  project: Project,
  { hand, selection, part, focusedId }: Pick<Workbench, 'hand' | 'selection' | 'part' | 'focusedId'>,
): string {
  const names = createNames(project);
  const jack = part?.kind === 'port' ? { instanceId: part.instanceId, portId: part.id } : null;
  if (hand.kind === 'cable') {
    const from = heldCable(project, hand.cable)?.plugged;
    // The jack it comes from is chosen still, right after taking it there.
    return `Cable${from ? ` from ${names.place(from)}` : ''} in hand.${jack && !(from && equalEndpoints(from, jack)) ? ` At ${names.place(jack)}, Enter plugs in.` : ''}`;
  }
  if (hand.kind === 'modules') {
    const { title, detail } = describeDrop(project, hand.modules, hand.drop);
    return ['In hand:', sentence(title), detail && sentence(detail)].filter(Boolean).join(' ');
  }
  if (selection.kind === 'cables') {
    if (selection.ids.length > 1) return `${selection.ids.length} cables selected.`;
    const cable = project.patch.connections.find(({ id }) => id === selection.ids[0]);
    if (!cable) return '';
    const plugs = connectionWords(project, cable);
    return `Cable from ${names.place(cable.from)} to ${names.place(cable.to)} selected.${plugs ? ` ${plugs}.` : ''}`;
  }
  if (selection.kind === 'nothing') return '';
  if (selection.ids.length > 1) return `${selection.ids.length} modules selected.`;
  const { instances, definitionOf } = indexProject(project),
    instance = instances.get(selection.primary),
    definition = definitionOf(selection.primary);
  if (!instance || !definition) return '';
  if (jack) {
    const port = definition.ports.find(({ id }) => id === jack.portId),
      plugged = jackStack(project, jack).length;
    return `Jack ${names.jack(jack)} of ${names.module(instance.id)}, ${port?.direction === 'out' ? 'output' : port?.direction === 'in' ? 'input' : 'input or output'}, ${plugged ? counted(plugged, 'cable') : 'free'}.`;
  }
  const control = part && definition.controls.find(({ id }) => id === part.id);
  if (control) return `${control.label}, ${controlKindName(control)} of ${names.module(instance.id)}.`;
  const where = `${definition.manufacturer} ${definition.model}, ${definition.hp} HP, ${placeName(instance, placeOf(project, instance.id))}`;
  return focusedId === instance.id ? `Looking closely at ${where}.` : `${where}, selected.`;
}
