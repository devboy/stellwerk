import type { Project } from '../../generated/contracts.ts';
import type { FocusScene, Neighbour } from '../../design/layouts/focusLayout.ts';
import type { Size } from '../../design/layouts/stage.ts';
import { moduleConnections, type PatchedJack } from '../../model/connections.ts';

export type FocusNeighbours = Pick<FocusScene, 'sources' | 'destinations'>;

/** What a module is patched to: what feeds it and what it feeds, each with the height at which its cables go in. */
export function focusNeighbours(
  project: Project,
  instanceId: string,
  sizeOf: (id: string) => Size | null,
): FocusNeighbours {
  const { inputs, outputs } = moduleConnections(project, instanceId);
  const gather = (jacks: readonly PatchedJack[]): Neighbour[] => {
    const heights = new Map<string, number[]>();
    for (const { port, cables } of jacks)
      for (const { other } of cables) {
        if (other.instanceId === instanceId) continue;
        heights.set(other.instanceId, [...(heights.get(other.instanceId) ?? []), port.yMm]);
      }
    return [...heights].flatMap(([id, at]) => {
      const size = sizeOf(id);
      return size ? [{ id, size, at: at.reduce((sum, y) => sum + y, 0) / at.length }] : [];
    });
  };
  return { sources: gather(inputs), destinations: gather(outputs) };
}
