import type { Patched } from '../model/patched.ts';
import type { Connection, Endpoint, Project } from '../generated/contracts.ts';
import { equalEndpoints, indexProject } from '../model/projectIndex.ts';
import { jackStack } from '../model/stacks.ts';
import { isReal } from '../model/placement.ts';

export type Direction = 'left' | 'right' | 'up' | 'down';

/** The rows of the case with their modules from left to right, and the desk as one more row at the end. */
function rowsOf(project: Project): { id: string; middle: number }[][] {
  const { definitionOf, placements } = indexProject(project);
  const widthOf = (id: string) => definitionOf(id)?.hp ?? 0;
  const rows = project.case.rows.map(row =>
    project.case.placements
      .filter(({ rowId }) => rowId === row.id)
      .map(({ instanceId, xHp }) => ({ id: instanceId, middle: xHp + widthOf(instanceId) / 2 }))
      .sort((a, b) => a.middle - b.middle),
  );
  const desk = project.instances
    .filter(instance => isReal(instance) && !placements.has(instance.id))
    .map(({ id }, index) => ({ id, middle: index * 20 }));
  return [...rows, desk].filter(row => row.length);
}

/** The module where the keyboard begins: the leftmost of the top row, or of the desk if the case is empty. */
export const firstModule = (project: Project): string | null => rowsOf(project)[0]?.[0]?.id ?? null;

/** The module next to this one, or the nearest in the row above or below. */
export function neighbour(project: Project, id: string, direction: Direction): string | null {
  const rows = rowsOf(project),
    index = rows.findIndex(row => row.some(item => item.id === id)),
    row = rows[index],
    at = row?.findIndex(item => item.id === id) ?? -1;
  if (!row) return null;
  if (direction === 'left' || direction === 'right') return row[at + (direction === 'right' ? 1 : -1)]?.id ?? null;
  const next = rows[index + (direction === 'down' ? 1 : -1)],
    { middle } = row[at]!;
  return (
    next?.reduce((best, item) => (Math.abs(item.middle - middle) < Math.abs(best.middle - middle) ? item : best)).id ??
    null
  );
}

/** The jacks of a module in reading order. */
export function jackAfter(project: Project, instanceId: string, portId: string | null, step: 1 | -1): string | null {
  const { instances, definitionOf } = indexProject(project),
    instance = instances.get(instanceId),
    definition = definitionOf(instanceId);
  const turned = instance?.rotationDeg === 180 ? -1 : 1,
    line = (yMm: number) => Math.round(yMm / 7);
  const ports = [...(definition?.ports ?? [])].sort((a, b) => turned * (line(a.yMm) - line(b.yMm) || a.xMm - b.xMm));
  if (!ports.length) return null;
  const at = ports.findIndex(({ id }) => id === portId);
  return ports[at < 0 ? (step > 0 ? 0 : ports.length - 1) : (at + step + ports.length) % ports.length]!.id;
}

/** The cable that leads away from a jack, preferring the one that was followed here, and the jack at its other end. */
export function otherEnd(
  project: Patched,
  jack: Endpoint,
  followed: string | null,
): { cable: Connection; jack: Endpoint } | null {
  const stack = jackStack(project, jack),
    cable = stack.find(({ id }) => id === followed) ?? stack.at(-1);
  return cable ? { cable, jack: equalEndpoints(cable.from, jack) ? cable.to : cable.from } : null;
}
