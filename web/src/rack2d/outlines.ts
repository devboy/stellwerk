import type { Definition } from '../generated/contracts.ts';
import { anchorOutlines, type AnchorOutlines } from '../hardware/controlOutline.ts';

const known = new WeakMap<Definition, AnchorOutlines>();

/** The shared outlines, worked out once per definition: panels and cables ask for them all the time. */
export function outlinesOf(definition: Definition): AnchorOutlines {
  let outlines = known.get(definition);
  if (!outlines) known.set(definition, (outlines = anchorOutlines(definition)));
  return outlines;
}
