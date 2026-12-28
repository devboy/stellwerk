import type { Connection, Placement, Project } from '../../generated/contracts.ts';
import type { RackMark, Shown } from '../../model/marks.ts';
import type { ModuleChange, RackComparison } from './compareRacks.ts';
import { createPlaces, type Places } from './places.ts';

export type Side = 'before' | 'after';

const overlaps = (project: Project, places: Places, { rowId, xHp }: Placement, hp: number) =>
  project.case.placements.some(
    other => other.rowId === rowId && other.xHp < xHp + hp && xHp < other.xHp + places.hp(other.instanceId),
  );

/** Cables that are only in the other state, drawn along because both their jacks are still there. */
function ghosts({ cables }: RackComparison, places: Places): Connection[] {
  return cables.flatMap(({ kind, before }) =>
    kind === 'removed' && before && places.jackExists(before.from) && places.jackExists(before.to)
      ? [{ ...before, id: `removed:${before.id}` }]
      : [],
  );
}

/** One side of a comparison as the rack itself, with everything marked that differs from the other side. */
export function comparisonPicture(
  sides: Record<Side, { name: string; project: Project }>,
  comparison: RackComparison,
  side: Side,
): Shown & { project: Project } {
  const { name, project } = sides[side],
    was = createPlaces(sides.before.project),
    is = createPlaces(sides.after.project);
  const frame = (
    kind: RackMark['kind'],
    { instanceId, name: module }: ModuleChange,
    at: Placement,
    note: string,
  ): RackMark => ({
    kind,
    rowId: at.rowId,
    xHp: at.xHp,
    hp: is.hp(instanceId) || was.hp(instanceId),
    label: note ? `${module} ${note}` : module,
  });
  const modules = comparison.modules.flatMap((change): RackMark[] => {
    const { kind, from, to, instanceId } = change;
    if (side === 'before')
      return !from
        ? []
        : kind === 'removed'
          ? [frame('removed', change, from, '')]
          : [
              frame(
                'moved',
                change,
                from,
                kind === 'turned'
                  ? 'will be turned'
                  : kind === 'refaced'
                    ? 'gets another panel'
                    : `goes to ${is.at(to!)}`,
              ),
            ];
    if (kind === 'turned' || kind === 'refaced')
      return [frame('moved', change, to!, kind === 'turned' ? 'turned' : 'new panel')];
    if (to) return [frame(from ? 'moved' : 'added', change, to, from ? `from ${was.at(from)}` : '')];
    return from && !overlaps(project, is, from, was.hp(instanceId)) ? [frame('removed', change, from, 'was here')] : [];
  });
  if (side === 'before') {
    return {
      name,
      project,
      marks: [
        ...modules,
        ...comparison.cables.flatMap(({ kind, before }): RackMark[] =>
          before && kind !== 'recoloured' ? [{ kind: kind === 'moved' ? 'moved' : 'removed', cableId: before.id }] : [],
        ),
      ],
    };
  }
  const gone = ghosts(comparison, is);
  return {
    name,
    project: gone.length
      ? { ...project, patch: { ...project.patch, connections: [...project.patch.connections, ...gone] } }
      : project,
    marks: [
      ...modules,
      ...comparison.cables.flatMap(({ kind, after }): RackMark[] =>
        after ? [{ kind: kind === 'added' ? 'added' : 'moved', cableId: after.id }] : [],
      ),
      ...gone.map(({ id }): RackMark => ({ kind: 'removed', cableId: id })),
    ],
  };
}
