import { LIGHT, LIT, type Dusk } from '../design/scene.ts';
import { heldCable } from '../model/cableInHand.ts';
import type { SceneProps } from './scene.ts';

/** What stands in the light, how bright it is there, and what is left of the light everywhere else. The same in 2D and 3D. */
export type StageSituation = {
  dusk: Dusk;
  ids: readonly string[];
  light: number;
  /** One of them that stands out among the others. */ chosen: string | null;
};

/** The modules a cable leads to from this one. */
function neighbours({ patch: { connections } }: SceneProps['project'], instanceId: string): string[] {
  const found = new Set(
    connections.flatMap(({ from, to }) =>
      from.instanceId === instanceId ? [to.instanceId] : to.instanceId === instanceId ? [from.instanceId] : [],
    ),
  );
  found.delete(instanceId);
  return [...found];
}

type Props = Pick<SceneProps, 'project' | 'focusedId' | 'cableInHand' | 'modulesInHand' | 'lit'>;

/** At rest the studio keeps its own light. It only sinks into dusk while something is in the hand, in focus or asked for. */
export function stageLight(
  { project, focusedId, cableInHand, modulesInHand, lit }: Props,
  pointedAt: string | null,
): StageSituation {
  const situation = (
    dusk: Dusk,
    ids: readonly string[],
    light: number = LIT.plain,
    chosen: string | null = null,
  ): StageSituation => ({ dusk, ids, light, chosen });
  if (modulesInHand) return situation(LIGHT.modules, modulesInHand.ids, LIT.chosen);
  if (cableInHand && !focusedId)
    return situation(
      LIGHT.cable,
      [heldCable(project, cableInHand)?.plugged?.instanceId, pointedAt].filter(id => id != null),
    );
  if (lit)
    return situation(
      LIGHT[lit.look],
      lit.instanceIds,
      lit.look === 'search' ? LIT.found : LIT.plain,
      lit.chosen ?? null,
    );
  if (focusedId)
    return situation(LIGHT.focus, [...neighbours(project, focusedId), focusedId], LIT.neighbour, focusedId);
  return situation(LIGHT.rest, []);
}
