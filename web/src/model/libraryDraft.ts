import {
  KIND_OF_CONTROL_TYPE,
  UNSAFE_QUERY_KEYS,
  type Control,
  type Definition,
  type Port,
  type Project,
  type Source,
  type ModuleDraft,
} from '../generated/contracts.ts';
import { resolveControlPhysicalSite } from '../hardware/physicalControlBinding.ts';
import { hasSetting, isRound, takesAxis, takesColor, takesSlot, takesSweep } from '../hardware/controlPhysicalType.ts';

export type AnchorKind = 'port' | 'control';

export function sourceURLIsSafe(value: string): boolean {
  // URL() repairs what the server refuses: "https:host", surrounding space, a user before the host.
  if (!/^https?:\/\/[^/?#\\@\s]+([/?#]|$)/i.test(value)) return false;
  try {
    const url = new URL(value);
    if (
      (url.protocol !== 'https:' && url.protocol !== 'http:') ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.hash ||
      /[\u0000-\u001f\u007f-\u009f]/.test(value)
    )
      return false;
    for (const key of url.searchParams.keys()) if (UNSAFE_QUERY_KEYS.includes(key.toLowerCase())) return false;
    return true;
  } catch {
    return false;
  }
}

export function hasPanelAssetProvenance(source: Source): boolean {
  return Boolean(source.url.trim() || source.label.trim() || source.license?.trim());
}

export function panelAssetSourceIsValid(source: Source): boolean {
  return !hasPanelAssetProvenance(source) || sourceURLIsSafe(source.url.trim());
}

export function blankLibraryDefinition(id: string, manufacturer = '', model = ''): Definition {
  return {
    id,
    manufacturer,
    model,
    variant: '',
    hp: 1,
    panelHeightMm: 128.5,
    ports: [],
    controls: [],
    sources: [],
    annotationStatus: 'Unreviewed draft',
  };
}

export function duplicateDefinition(definition: Definition, id: string): Definition {
  const copy = structuredClone(definition);
  copy.id = id;
  return copy;
}

export function anchorIdsAreUnique(ports: Port[], controls: Definition['controls']): boolean {
  return (
    new Set(ports.map(port => port.id)).size === ports.length &&
    new Set(controls.map(control => control.id)).size === controls.length
  );
}

export function controlWithKind(control: Control, kind: Control['kind']): Control {
  const next = { ...control, kind };
  if (control.physicalType !== undefined && KIND_OF_CONTROL_TYPE[control.physicalType] !== kind)
    delete next.physicalType;
  if (!takesSlot(next)) {
    delete next.travelMm;
    delete next.capWidthMm;
    delete next.capLengthMm;
  }
  if (!takesAxis(next)) {
    delete next.axis;
    delete next.angleDeg;
  }
  if (!takesColor(next)) delete next.color;
  // A key can have a clear, lit cap too.
  if (!isRound(next) && next.kind !== 'button') delete next.capFinish;
  if (!isRound(next)) {
    delete next.bodyColor;
    delete next.bodyFinish;
  }
  if (!takesSweep(next)) {
    delete next.startDeg;
    delete next.endDeg;
  }
  if (next.kind === 'joystick' || !hasSetting(next)) {
    delete next.min;
    delete next.max;
    delete next.step;
    delete next.options;
  }
  if (!hasSetting(next)) {
    delete next.default;
    delete next.keycap;
  }
  return next;
}

export function controlDisplayLabel(controls: readonly Control[], control: Control): string {
  if (!control.physicalBinding) return control.label;
  const actuator = resolveControlPhysicalSite(controls, control.id);
  const modifier = controls.find(candidate => candidate.id === control.physicalBinding?.modifierControlId);
  if (!actuator || !modifier) return `${control.label} (invalid physical binding)`;
  return `${control.label} (${modifier.label} + ${actuator.label})`;
}

export function removalImpact(
  project: Project,
  definitionId: string,
  kind: AnchorKind,
  anchorId: string,
  controls = project.definitions?.find(definition => definition.id === definitionId)?.controls ?? [],
): string[] {
  const instances = project.instances.filter(instance => instance.definitionId === definitionId);
  if (kind === 'control') {
    const valueImpacts = instances
      .filter(instance => Object.hasOwn(instance.values, anchorId))
      .map(instance => `instance ${instance.id}`);
    const bindingImpacts = controls
      .filter(
        control =>
          control.id !== anchorId &&
          (control.physicalBinding?.actuatorControlId === anchorId ||
            control.physicalBinding?.modifierControlId === anchorId),
      )
      .map(control => `control ${control.id} uses this physical binding`);
    return [...valueImpacts, ...bindingImpacts];
  }
  const instanceIds = new Set(instances.map(instance => instance.id));
  return project.patch.connections.flatMap(connection => {
    const from = instanceIds.has(connection.from.instanceId) && connection.from.portId === anchorId;
    const to = instanceIds.has(connection.to.instanceId) && connection.to.portId === anchorId;
    return from || to
      ? [`cable ${connection.id} (instance ${from ? connection.from.instanceId : connection.to.instanceId})`]
      : [];
  });
}

export function csvPowerSummary(module: Pick<ModuleDraft, 'current5v' | 'currentPlus' | 'currentMin'>): string {
  const value = (current: number | null) => (current === null ? 'not supplied' : String(current));
  return `+5 V: ${value(module.current5v)} · +12 V: ${value(module.currentPlus)} · −12 V: ${value(module.currentMin)}`;
}

const csvMetadataSource = (module: ModuleDraft) => ({
  url: 'https://modulargrid.net/',
  label: `Imported ModularGrid CSV metadata · module ID ${module.moduleId} · CSV record rows ${module.sourceRows.join(', ')} · vendor ID ${module.vendorId ?? 'not supplied'} · Power draw ${csvPowerSummary(module)} · ${module.occurrences} rack occurrence(s)`,
});

export function csvMetadataDraft(module: ModuleDraft): Definition {
  return {
    id: '',
    manufacturer: module.manufacturer ?? '',
    model: module.model,
    variant: '',
    hp: module.hp,
    panelHeightMm: 128.5,
    ...(module.depthMm === null ? {} : { depthMm: module.depthMm }),
    ...(module.isPassive === null ? {} : { passive: module.isPassive }),
    ports: [],
    controls: [],
    sources: [csvMetadataSource(module)],
    description: `ModularGrid CSV metadata · module ID ${module.moduleId} · CSV record rows ${module.sourceRows.join(', ')} · vendor ID ${module.vendorId ?? 'not supplied'} · Power draw ${csvPowerSummary(module)}. Requires manual review; CSV does not provide physical height, panel revision, layout, or artwork.`,
    annotationStatus:
      'ModularGrid CSV metadata draft · manual review required; physical height, panel revision, layout, and artwork absent',
  };
}

export function mergeCSVMetadata(
  target: Definition,
  module: ModuleDraft,
  edited: Pick<Definition, 'manufacturer' | 'model' | 'hp' | 'depthMm' | 'passive'>,
): Definition {
  const metadataSource = csvMetadataSource(module);
  return {
    ...target,
    manufacturer: edited.manufacturer,
    model: edited.model,
    hp: edited.hp,
    ...(edited.depthMm === undefined ? {} : { depthMm: edited.depthMm }),
    ...(edited.passive === undefined ? {} : { passive: edited.passive }),
    sources: [
      ...target.sources.filter(
        source =>
          source.url !== metadataSource.url ||
          !source.label.startsWith(`Imported ModularGrid CSV metadata · module ID ${module.moduleId} ·`),
      ),
      metadataSource,
    ],
  };
}

/** One part of a module's id: what a name is in lower-case letters, digits and hyphens. */
const slug = (name: string) =>
  name
    .replaceAll('µ', 'u')
    .replaceAll('ł', 'l')
    .replaceAll('Ł', 'l')
    .normalize('NFKD')
    .replace(/\p{M}|'/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-|-$/g, '');

/** The wanted id, with a number behind it where a module has it already. */
export function freeID(wanted: string, definitions: readonly Pick<Definition, 'id'>[]): string {
  const taken = new Set(definitions.map(({ id }) => id));
  let id = wanted;
  for (let number = 2; taken.has(id); number++) id = `${wanted}-${number}`;
  return id;
}

/** The name of a module in a library, "maker/model". */
export const moduleID = (manufacturer: string, model: string) =>
  `${slug(manufacturer) || 'unknown'}/${slug(model) || 'module'}`;
