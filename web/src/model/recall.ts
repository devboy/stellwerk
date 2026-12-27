import { makersWord } from './caseChange.ts';
import { notedPositions } from './knobPosition.ts';
import { drawWords } from './power.ts';
import { indexProject } from './projectIndex.ts';
import type { Connection, Endpoint, Instance, Project } from '../generated/contracts.ts';
import { namesOnCable, tagsOfCable } from './tags.ts';
import { connectionWords } from './commands.ts';

type ProjectIndex = ReturnType<typeof indexProject>;
type Names = { instance(instance: Instance): string; cable(connection: Connection): string };

/** What a module and a cable are called in the text: by maker and model, and where it is. */
function namesIn({ instances, definitionOf, drawn, placements, rows }: ProjectIndex): Names {
  const instanceLabel = (instance: Instance): string => {
    const definition = drawn(instance),
      placement = placements.get(instance.id),
      row = placement && rows.get(placement.rowId);
    const moduleName = definition
      ? `${definition.manufacturer} ${definition.model}${definition.variant ? ` (${definition.variant})` : ''}`
      : `Unknown module (${instance.definitionId})`;
    const location =
      placement && row ? `${row.label} row, ${placement.xHp} HP` : `${instance.status}; ID ${instance.id}`;
    return `${moduleName} [${location}]`;
  };
  const endpointLabel = (endpoint: Endpoint): string => {
    const instance = instances.get(endpoint.instanceId);
    const port = definitionOf(endpoint.instanceId)?.ports.find(item => item.id === endpoint.portId);
    return `${instance ? instanceLabel(instance) : `Unknown module (ID ${endpoint.instanceId})`}${port ? ` — ${port.label}` : ` — unknown port (${endpoint.portId})`}`;
  };
  return {
    instance: instanceLabel,
    cable: connection => `${endpointLabel(connection.from)} → ${endpointLabel(connection.to)}`,
  };
}

function caseLines({ case: rackCase }: Project): string[] {
  const lines = ['Case dimensions and provenance:'],
    word = makersWord(rackCase),
    spec = word?.build;
  if (word)
    lines.push(
      `  ${[word.manufacturer, spec?.model].filter(Boolean).join(' ')}${word.finish ? `, ${word.finish}` : ''}`,
    );
  if (spec) {
    lines.push(`  Open: ${formatDimensions(spec.openMm)}; closed: ${formatDimensions(spec.closedMm)}.`);
    lines.push(
      `  Hardware recorded: ${spec.powerSupplyCount} × ${spec.powerSupplyLabel}; ${spec.busBoardCount} bus boards.`,
    );
    lines.push('  Dimensions are source-recorded specifications, not a measurement of this particular case.');
  } else {
    lines.push('  Dimensions and hardware specification are not documented.');
  }
  if (rackCase.limits?.supplyMa) lines.push(`  Supplies give: ${drawWords(rackCase.limits.supplyMa)}.`);
  lines.push(`  Geometry confidence: ${rackCase.geometryConfidence || 'not documented'}.`);
  if (rackCase.sourceNotes.length) {
    lines.push('  Source notes:');
    rackCase.sourceNotes.forEach(note => lines.push(`    - ${note}`));
  }
  return lines;
}

const inventoryClass = ({ status }: Instance, placed: boolean) =>
  status === 'owned'
    ? placed
      ? 'physical, mounted'
      : 'owned, placement not documented'
    : status === 'planned'
      ? 'planned, not physical inventory'
      : status === 'off-rack'
        ? status
        : 'source-only record, not physical inventory';

function moduleLines(project: Project, { drawn, placements, rows, banks }: ProjectIndex, names: Names): string[] {
  const lines = ['Modules:'];
  if (!project.instances.length) lines.push('  None.');
  for (const instance of project.instances) {
    const definition = drawn(instance);
    const placement = placements.get(instance.id);
    const row = placement && rows.get(placement.rowId);
    const bank = row && banks.get(row.bankId);
    const details = [
      definition ? `${definition.hp} HP` : undefined,
      placement && row
        ? `${row.label} row at ${placement.xHp} HP${bank ? ` (${bank.label} plane, ${90 - bank.tiltDeg}° above table)` : ''}`
        : placement
          ? `placement row ${placement.rowId} at ${placement.xHp} HP`
          : undefined,
      `inventory: ${inventoryClass(instance, !!placement)}`,
      instance.rotationDeg === 180 ? 'rotated 180°' : undefined,
      `ID: ${instance.id}`,
    ].filter(Boolean);
    lines.push(`  - ${names.instance(instance)} — ${details.join('; ')}.`);
    if (instance.notes?.trim()) lines.push(`    Notes: ${instance.notes.trim()}`);
    const noted = notedPositions(instance.values, definition?.controls ?? []);
    if (noted.length)
      lines.push(`    Knob positions: ${noted.map(({ label, words }) => `${label} ${words}`).join(', ')}.`);
    if (Object.keys(instance.settings ?? {}).length) {
      lines.push(
        `    Recorded settings: ${Object.entries(instance.settings!)
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(', ')}.`,
      );
    } else if (!noted.length) {
      lines.push('    Settings: not documented.');
    }
  }
  return lines;
}

function cableLines(project: Project, names: Names): string[] {
  const { patch } = project;
  const lines = [`Cables (${patch.connections.length}):`];
  if (!patch.connections.length) lines.push('  None.');
  for (const connection of patch.connections) {
    const plugs = connectionWords(project, connection);
    lines.push(
      `  - ${names.cable(connection)}${plugs ? `, ${plugs}` : ''}${connection.color ? ` [${connection.color}]` : ''}${connection.annotation ? ` — ${connection.annotation}` : ''} (ID ${connection.id}).`,
    );
  }
  lines.push('  This is a documented patch description; it does not verify electrical compatibility or response.');
  return lines;
}

/** A cable between things of the desk, as the printed sheet names its ends. */
export type DeskCableText = { from: string; to: string; plugs?: string; color?: string; note?: string };

export function deskLines(cables: readonly DeskCableText[]): string[] {
  if (!cables.length) return [];
  return [
    `On the desk (${cables.length}):`,
    ...cables.map(
      ({ from, to, plugs, color, note }) =>
        `  - ${from} → ${to}${plugs ? `, ${plugs}` : ''}${color ? ` [${color}]` : ''}${note ? ` — ${note}` : ''}.`,
    ),
    '',
  ];
}

function tagLines(project: Project, names: Names): string[] {
  const { connections, paths } = project.patch;
  const lines = [`Tags (${paths.length}):`];
  if (!paths.length) lines.push('  None.');
  for (const tag of paths) {
    const members = tag.connectionIds
      .map(id => connections.find(connection => connection.id === id))
      .filter((connection): connection is Connection => !!connection);
    lines.push(`  - ${tag.label}${tag.annotation ? ` — ${tag.annotation}` : ''}:`);
    if (!members.length) lines.push('    No cables.');
    for (const connection of members) lines.push(`    • ${names.cable(connection)} (cable ${connection.id}).`);
  }
  const several = connections.filter(({ id }) => tagsOfCable(project, id).length > 1);
  if (several.length) {
    lines.push('  Cables with several tags:');
    for (const connection of several)
      lines.push(`    - ${names.cable(connection)}: ${namesOnCable(project, connection.id).join(', ')}.`);
  }
  return lines;
}

/** Build a plain-text, source-honest summary suitable for copying into another tool. */
export function formatPatchRecall(project: Project, name: string, onDesk: readonly DeskCableText[] = []): string {
  const index = indexProject(project),
    names = namesIn(index);
  return [
    `Patch recall: ${name}`,
    `Case: ${project.case.name}`,
    '',
    ...caseLines(project),
    '',
    ...moduleLines(project, index, names),
    '',
    ...cableLines(project, names),
    '',
    ...deskLines(onDesk),
    ...tagLines(project, names),
  ].join('\n');
}

function formatDimensions(dimensions: { widthMm: number; heightMm: number; depthMm: number }): string {
  return `${dimensions.widthMm} × ${dimensions.heightMm} × ${dimensions.depthMm} mm (W × H × D)`;
}
