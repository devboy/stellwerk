import type { Project } from '../generated/contracts.ts';
import type { Loose } from '../model/desk/lying.ts';
import { caseOutline, type Rect } from '../model/desk/outline.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet } from './cabinet.ts';
import { looseModules } from './deskGear.ts';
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

/** What a rack takes of the desk: its case, in its own frame, and the modules that are not in it. */
export function rackFootprint(project: Project): { case: Rect; loose: Loose[] } {
  return { case: caseOutline(caseBounds(project)), loose: looseModules(project) };
}
