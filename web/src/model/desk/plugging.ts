/** A cable plugged in where at least one end was or is on the desk: what that changes in the rack at hand and on the desk. */
import type { DeskCable, DeskEnd, DeskOp, DeskTag, Project, Thing } from '../../generated/contracts.ts';
import { addCable, annotateCable, removeCables } from '../commands.ts';
import { bringTags, onCable, type Tag } from '../tags.ts';
import { cableHome } from './cables.ts';
import { bringTagsToDesk } from './cableTags.ts';

type Plugging = {
  /** The rack at hand, or null when none is in view. */
  rack: Project | null;
  desk: { things: readonly Thing[]; cables: readonly DeskCable[]; tags: readonly DeskTag[] };
  from: DeskEnd;
  to: DeskEnd;
  /** What the cable is like, a new one as well as one that is moved. */
  like: { color?: string; annotation?: string; tags: readonly Tag[] };
  /** The cable that is moved, by where it was kept; a new one was nowhere. */
  was: { id: string; home: 'rack' | 'desk' } | null;
};

/** The ids a desk takes for its cables. */
const DESK_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export type PlugStep = {
  rack: ((current: Project) => Project) | null;
  ops: DeskOp[];
  /** The cable as it is on the desk from now on, or null for one within the rack. */
  onDesk: string | null;
};

/** Wherever the cable goes, what it is like goes with it. */
export function plugStep(
  { rack, desk, from, to, like, was }: Plugging,
  newId = () => crypto.randomUUID() as string,
): PlugStep {
  const { color, annotation, tags } = like,
    out = (current: Project) => (was?.home === 'rack' ? removeCables(current, [was.id]) : current),
    ops: DeskOp[] = was?.home === 'desk' ? [{ disconnect: { cable: was.id } }] : [];
  if (cableHome(desk.things, from, to) !== 'desk')
    return {
      ops,
      onDesk: null,
      rack(current) {
        const next = addCable(
          out(current),
          { instanceId: from.instance!, portId: from.port },
          { instanceId: to.instance!, portId: to.port },
          color,
        );
        const { id } = next.patch.connections.at(-1)!;
        return bringTags(annotateCable(next, id, annotation ?? ''), onCable(tags, id));
      },
    };
  const id = was && DESK_ID.test(was.id) ? was.id : newId(),
    cable: DeskCable = { id, from, to, color, annotation },
    plugged = { tags: desk.tags, cables: [...desk.cables.filter(other => other.id !== was?.id), cable] };
  return {
    ops: [...ops, { connect: { cable } }, ...bringTagsToDesk(rack && out(rack), plugged, onCable(tags, id))],
    onDesk: id,
    rack: was?.home === 'rack' ? out : null,
  };
}
