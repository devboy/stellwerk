import assert from 'node:assert/strict';
import test from 'node:test';
import { indexProject } from '../model/projectIndex.ts';
import { patched } from '../model/testProject.ts';
import { flatStage } from './focusStage.ts';
import { jackFinder } from './plugs.ts';
import { layoutRack } from './rackLayout.ts';

const inside = (
  point: { x: number; y: number },
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
) => point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;

test('nothing on the stage overlaps, sources stand left, and every plug is at its own module and in the picture', () => {
  const project = patched(),
    { modules } = layoutRack(project),
    { placements } = indexProject(project);
  for (const id of placements.keys())
    for (const picture of [
      { width: 3840, height: 2000 },
      { width: 1100, height: 720 },
    ]) {
      const stage = flatStage(project, modules, id, picture)!,
        home = stage.places.get(id)!,
        all = [...stage.places.values()],
        find = jackFinder(project, stage.places);
      for (const cable of project.patch.connections.filter(item => stage.cableIds.has(item.id)))
        for (const end of [cable.from, cable.to]) {
          const { at } = find(end)!;
          assert.ok(inside(at, stage.places.get(end.instanceId)!) && inside(at, stage.bounds));
          if (cable.to.instanceId === id && end.instanceId !== id) assert.ok(at.x < home.x);
        }
      all.forEach((a, index) =>
        all
          .slice(index + 1)
          .forEach(b =>
            assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y),
          ),
      );
    }
});
