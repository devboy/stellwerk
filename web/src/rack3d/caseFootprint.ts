import type { Project } from '../generated/contracts.ts';
import { caseOutline, cornersOf, rectAround, type Rect } from '../model/desk/outline.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet } from './cabinet.ts';
import { planBeside } from './deskGear.ts';
import type { Bounds3 } from './workspaceLayout.ts';

const known = new Map<string, Bounds3>();

/** Only the built body says honestly how far a case reaches, handles and feet with it, so each shape is built once. */
function caseBounds(project: Project): Bounds3 {
  const { body, banks, rows } = project.case,
    shape = JSON.stringify([body, banks, rows]);
  let own = known.get(shape);
  if (!own) {
    const kit = createCaseKit(),
      cabinet = buildCabinet(project, kit);
    own = cabinet.bounds;
    cabinet.dispose();
    kit.dispose();
    known.set(shape, own);
  }
  return own;
}

/**
 * What a rack takes of the desk, in its own frame: its case, and the strip from the first to the last thing that lies
 * beside it, or null while nothing lies there.
 */
export function rackFootprint(project: Project): { case: Rect; beside: Rect | null } {
  const bounds = caseBounds(project),
    lying = [...planBeside(project, { bounds }).gear.values()];
  return {
    case: caseOutline(bounds),
    beside: lying.length
      ? rectAround(
          lying.flatMap(({ x, z, width, depth }) => cornersOf({ minX: x, maxX: x + width, minZ: z, maxZ: z + depth })),
        )
      : null,
  };
}
