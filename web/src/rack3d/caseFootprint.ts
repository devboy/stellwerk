import type { Project } from '../generated/contracts.ts';
import type { Loose } from '../model/desk/lying.ts';
import { caseOutline, type Rect } from '../model/desk/outline.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet } from './cabinet.ts';
import { canHang } from './cableStand.ts';
import { looseModules } from './deskGear.ts';
import type { Bounds3 } from './workspaceLayout.ts';

type Built = { bounds: Bounds3; hangs: boolean };
const known = new Map<string, Built>();

/** Only the built body says honestly how far a case reaches, handles and feet with it, so each shape is built once. */
function built(project: Project): Built {
  const { body, banks, rows } = project.case,
    shape = JSON.stringify([body, banks, rows]);
  let own = known.get(shape);
  if (!own) {
    const kit = createCaseKit(),
      cabinet = buildCabinet(project, kit);
    own = { bounds: cabinet.bounds, hangs: canHang(cabinet, cabinet.bounds.min.y) };
    cabinet.dispose();
    kit.dispose();
    known.set(shape, own);
  }
  return own;
}

/** What a rack takes of the desk: its case, in its own frame, and the modules that are not in it. */
export function rackFootprint(project: Project): { case: Rect; loose: Loose[]; hangs: boolean } {
  const { bounds, hangs } = built(project);
  return { case: caseOutline(bounds), loose: looseModules(project), hangs };
}
