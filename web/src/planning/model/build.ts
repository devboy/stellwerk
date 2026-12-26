import type { Project } from '../../generated/contracts.ts';
import { panelKept } from '../../model/moduleLook.ts';

const byId = <Item>(items: readonly Item[], id: (item: Item) => string) =>
  [...items].sort((a, b) => (id(a) < id(b) ? -1 : 1));

/** Everything that takes a screwdriver to change: the case, and which modules are where. The server judges the same way. */
function buildOf({ case: { placements, ...enclosure }, instances, definitions }: Project): string {
  const modules = new Map(definitions.map(definition => [definition.id, definition]));
  return JSON.stringify([
    enclosure,
    byId(placements, ({ instanceId }) => instanceId).map(({ instanceId, rowId, xHp }) => [instanceId, rowId, xHp]),
    byId(instances, ({ id }) => id).map(({ id, definitionId, variant, status, rotationDeg = 0, locked = false }) => {
      const definition = modules.get(definitionId);
      return [
        id,
        definitionId,
        status,
        rotationDeg,
        locked,
        definition && [definition.hp, definition.panelHeightMm, panelKept(definition, variant)],
      ];
    }),
  ]);
}

/** Whether only cables, controls, tags, notes or the library differ. */
export const sameBuild = (before: Project, after: Project): boolean =>
  (before.case === after.case && before.instances === after.instances && before.definitions === after.definitions) ||
  buildOf(before) === buildOf(after);
