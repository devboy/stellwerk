import type { Project } from '../generated/contracts.ts';
import { caseOutline, type Rect } from '../model/desk/outline.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet } from './cabinet.ts';

const known = new Map<string, Rect>();

/**
 * What the case of a rack takes of the desk, in the frame of the rack. Only the built body says that honestly, handles
 * and feet with it, so each shape of case is built once to measure it.
 */
export function caseFootprint(project: Project): Rect {
  const { body, banks, rows } = project.case,
    shape = JSON.stringify([body, banks, rows]);
  let own = known.get(shape);
  if (!own) {
    const kit = createCaseKit(),
      cabinet = buildCabinet(project, kit);
    own = caseOutline(cabinet.bounds);
    cabinet.dispose();
    kit.dispose();
    known.set(shape, own);
  }
  return own;
}
