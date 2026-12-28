import { positionWords } from '../model/knobPosition.ts';
import type { Definition, Instance } from '../generated/contracts.ts';
import { controlKindName } from '../hardware/controlPhysicalType.ts';
import { jackOf, moduleOf, type RackTarget } from '../views/rackGesture.ts';
import { createNames } from '../model/names.ts';
import { joinedOutputs, jackStack, stackName, withCables } from '../model/stacks.ts';
import { deskPatch } from '../model/desk/wiring.ts';
import { SPEAKERS, type Endpoint } from '../generated/contracts.ts';
import { otherSide, type CableSide } from '../model/cableInHand.ts';
import type { DeskScene, DeskTarget } from '../views/desk.ts';
import { pointedDeskJack } from '../views/deskJacks.ts';
import { indexProject } from '../model/projectIndex.ts';
import { patchOf, type SceneProps } from '../views/scene.ts';
import type { Patched, Placed } from '../model/patched.ts';
import { namesOnCable } from '../model/tags.ts';
import { connectionWords, endpointInfo } from '../model/commands.ts';
import { cableJoint, isPin } from '../model/leads.ts';

export type Label = { title: string; detail?: string; warning?: boolean };

type Module = { instance: Instance; definition: Definition };
const moduleAt = (project: Patched, instanceId: string): Module | null => {
  const { instances, definitionOf } = indexProject(project),
    instance = instances.get(instanceId),
    definition = definitionOf(instanceId);
  return instance && definition ? { instance, definition } : null;
};
const fullName = ({ definition }: Module) => `${definition.manufacturer} ${definition.model}`;

/** What is selected, written on it. */
function selectionLabel(project: Patched, instanceId: string, count: number): Label | null {
  if (count > 1) return { title: `${count} modules` };
  const found = moduleAt(project, instanceId);
  return (
    found && {
      title: fullName(found),
      detail: `${found.definition.hp} HP`,
    }
  );
}

const JOINED = 'Two outputs are joined here';

/** A jack with what is plugged into it. `named` leaves out the module, whose name is written already. */
function jackLabel(patch: Patched, jack: Endpoint, named: boolean): Label {
  const names = createNames(patch),
    warning = joinedOutputs(patch)(jack),
    // A speaker has one jack, so it is named by its side.
    name =
      jack.instanceId === SPEAKERS
        ? `${names.jack(jack)} speaker · Input`
        : named
          ? names.jack(jack)
          : names.place(jack);
  const pin = isPin(endpointInfo(patch, jack).port);
  return { title: withCables(name, jackStack(patch, jack).length, pin), detail: warning ? JOINED : undefined, warning };
}

/** A jack that is not of the rack at hand: of a device, a speaker or another rack. It is read from the desk's patch. */
const deskJackLabel = (project: Patched, desk: DeskScene, jack: Endpoint) =>
  jackLabel(deskPatch(project, desk), jack, false);

type CableFact = (cableId: string) => string | undefined;

/** A cable, or with `side` its plug there, with what is known of it. `patch` has the cable and both its ends. */
function cableLabel(patch: Patched, cableId: string, side: CableSide | null, cableFact?: CableFact): Label | null {
  const cable = patch.patch.connections.find(({ id }) => id === cableId);
  if (!cable) return null;
  const names = createNames(patch),
    warning = joinedOutputs(patch)(cable.from),
    kind = cableFact?.(cable.id);
  const tags = namesOnCable(patch, cable.id)
    .filter(name => name !== kind)
    .join(', ');
  const plugs = connectionWords(patch, cable);
  const detail = (...facts: (string | false)[]) =>
    [kind, ...facts, plugs, tags].filter(Boolean).join(' · ') || undefined;
  // A plug is named by the jack it is in, so that it is clear which end comes out.
  if (side)
    return {
      title: stackName(patch, cable[side]),
      detail: detail(`${side === 'from' ? 'to' : 'from'} ${names.place(cable[otherSide(side)])}`, warning && JOINED),
      warning,
    };
  return {
    title: `${names.place(cable.from)} ${cableJoint(patch, cable)} ${names.place(cable.to)}`,
    detail: detail(warning && JOINED),
    warning,
  };
}

/** A cable between things. One with an end out of its jack says so in its menu, which also names the chosen one. */
function deskCableLabel(
  project: Patched,
  desk: DeskScene,
  at: Extract<DeskTarget, { cable: string }>,
  cableFact?: CableFact,
): Label | null {
  const cable = desk.cables.find(({ id }) => id === at.cable);
  if (!cable || cable.loose.from || cable.loose.to || (at.on === 'cable' && at.cable === desk.selectedCable))
    return null;
  return cableLabel(deskPatch(project, desk), at.cable, at.on === 'plug' ? at.side : null, cableFact);
}

/** What has the pointer on it, spelled out. `named` says that the module's name is written already, so it isn't written again. */
function pointedLabel(
  project: Placed,
  target: RackTarget,
  named: boolean,
  cableFact?: CableFact,
  desk?: DeskScene | null,
): Label | null {
  if (target.on === 'nothing') return null;
  if (target.on === 'desk') {
    if (!desk) return null;
    const { at } = target;
    if (at.on === 'cable' || at.on === 'plug') return deskCableLabel(project, desk, at, cableFact);
    const jack = pointedDeskJack(desk, at);
    return jack ? deskJackLabel(project, desk, jack) : null;
  }
  if (target.on === 'holder')
    return target.lead === 'clip' ? { title: 'Take a clip lead' } : { title: 'Take a cable', detail: 'C' };
  if (target.on === 'cable' || target.on === 'plug')
    return cableLabel(project, target.cableId, target.on === 'plug' ? target.side : null, cableFact);
  const found = moduleAt(project, target.instanceId);
  if (!found) return target.on === 'jack' && desk ? deskJackLabel(project, desk, jackOf(target)!) : null;
  if (target.on === 'jack') return jackLabel(project, jackOf(target)!, named);
  const control = target.on === 'control' ? found.definition.controls.find(({ id }) => id === target.id) : undefined;
  if (control) {
    const fact = positionWords(control, found.instance.values[control.id]) ?? controlKindName(control);
    return named
      ? { title: control.label, detail: fact }
      : { title: fullName(found), detail: `${control.label} · ${fact}` };
  }
  if (named) return null;
  const { instance, definition } = found,
    placed = project.case?.placements.some(item => item.instanceId === instance.id);
  const state = instance.status === 'planned' ? ' · Planned' : placed ? '' : ' · On the desk';
  return {
    title: fullName(found),
    detail: `${[definition.variant, `${definition.hp} HP`].filter(Boolean).join(' · ')}${definition.standIn ? ` · Not in ${definition.imported ? 'the library yet' : 'your library'}` : state}`,
  };
}

/** What a view shows of the hand, the selection and what else is going on, as far as it matters for what floats over it. */
type Showing = Pick<SceneProps, 'rack' | 'selectedCableId' | 'menuCableId' | 'cableInHand' | 'cableFact' | 'desk'>;

export type OverlayContent = {
  /** Written on the selected module. */
  title: Label | null;
  /** The module that shows a grip to pick it up with. */
  takes: string | null;
  /** The cable whose two plugs show one. */
  pulls: string | null;
  /** Written beside what the pointer is on. */
  pointed: Label | null;
  /** The chosen thing of the desk that shows a grip to move it with, and what is written on the one in hand. */
  thing: { takes: string | null; label: Label | null };
};

/** What floats over a thing of the desk: its grip while it is chosen, and in the hand whether it fits. */
function thingContent({ desk, cableInHand, rack }: Showing): OverlayContent['thing'] {
  const modulesInHand = rack?.modulesInHand;
  const { inHand = null, selectedThing = null, fixedThing, pointedThing = null, things = [] } = desk ?? {};
  const nameOf = (thing: string) => things.find(({ id }) => id === thing)?.name;
  if (!inHand) {
    const takes = cableInHand || modulesInHand || selectedThing === fixedThing ? null : selectedThing,
      // The chosen thing has its menu to name it.
      title = !selectedThing && pointedThing ? nameOf(pointedThing) : undefined;
    return { takes, label: title ? { title } : null };
  }
  const name = nameOf(inHand.thing);
  return {
    takes: null,
    label: name
      ? { title: name, detail: inHand.fits ? 'fits here' : (inHand.why ?? 'no room here'), warning: !inHand.fits }
      : null,
  };
}

/**
 * What floats over a view. There is one title per module, so `writesNames` says whether the view writes module names on
 * the rack itself, as the flat one does.
 */
export function overlayContent(showing: Showing, pointed: RackTarget, writesNames: boolean): OverlayContent {
  const { rack, selectedCableId, menuCableId } = showing,
    { selectedInstanceId = null, focusedId, marks = [], reportCase, selectedIds } = rack ?? {},
    project = patchOf(showing);
  const empty = !showing.cableInHand && !rack?.modulesInHand;
  const selected = empty && !focusedId ? selectedInstanceId : null;
  const title = !writesNames && selected ? selectionLabel(project, selected, selectedIds!.size) : null;
  const onCable = pointed.on === 'cable' || pointed.on === 'plug';
  // In case mode nothing in the rack is meant. In focus the cables are read in its sheet, and a cable's own menu names it.
  const silent =
    !!reportCase ||
    (!!focusedId && onCable) ||
    // The chosen knob or switch of the module in focus carries its own label.
    (!!focusedId && pointed.on === 'control' && rack?.part?.id === pointed.id) ||
    (pointed.on === 'cable' && pointed.cableId === menuCableId) ||
    (pointed.on === 'holder' && !empty);
  const named = writesNames || !!focusedId || (!!title && selectedIds!.size === 1 && moduleOf(pointed) === selected);
  return {
    title,
    thing: thingContent(showing),
    takes: selected,
    pulls:
      empty && !marks.length && selectedCableId && project.patch.connections.some(({ id }) => id === selectedCableId)
        ? selectedCableId
        : null,
    pointed: silent ? null : pointedLabel(project, pointed, named, showing.cableFact, showing.desk),
  };
}
