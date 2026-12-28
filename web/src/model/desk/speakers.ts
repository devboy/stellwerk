/**
 * Racks from before every desk had speakers hold a module that stood for the monitors beside the case. This is the one
 * step that gives its cables, with their tags, to the speakers and lets it go. It is never taken unasked: saved patches of
 * the rack hold the cables as they were.
 */
import {
  SPEAKER_PORTS,
  SPEAKERS,
  type DeskCable,
  type DeskEnd,
  type DeskOp,
  type DeskTag,
  type Endpoint,
  type Project,
} from '../../generated/contracts.ts';
import { removeModule } from '../commands.ts';
import { indexProject } from '../projectIndex.ts';
import { onCable, tagsOfCable, type Tag } from '../tags.ts';
import { endName, sameEnd, type DeskParts } from './cables.ts';
import { bringTagsToDesk } from './cableTags.ts';

export const MONITOR_MODULE = 'generic/stereo-monitor';

const SPEAKER_OF: Readonly<Record<string, (typeof SPEAKER_PORTS)[number]>> = {
  inputL: SPEAKER_PORTS[0],
  inputR: SPEAKER_PORTS[1],
};

export type SpeakerStep = {
  /** The rack without the monitor and the cables into it. */
  rack(current: Project): Project;
  /** What the desk gets instead, once the rack stands on it. */
  ops: DeskOp[];
};

/** Null unless all of these modules are monitors whose every cable the speakers can take. */
export function speakerStep(
  project: Project,
  ids: readonly string[],
  /** What the rack is on its desk, and the cables and tags that are there already. */
  { thing, cables, tags }: { thing: string; cables: readonly DeskCable[]; tags?: readonly DeskTag[] },
  newId: () => string,
): SpeakerStep | null {
  const { instances } = indexProject(project),
    going = new Set(ids),
    monitor = (id: string) => {
      const instance = instances.get(id);
      return instance?.definitionId === MONITOR_MODULE && !instance.locked;
    };
  if (!ids.length || !ids.every(monitor)) return null;

  const parts: DeskParts = {
    things: [{ id: thing, rack: thing, place: { x: 0, z: 0 } }],
    project: () => project,
    gear: () => undefined,
  };
  const named = (end: DeskEnd): DeskEnd => ({ ...end, was: endName(parts, end) });
  const endOf = ({ instanceId, portId }: Endpoint): DeskEnd | null => {
    if (!going.has(instanceId)) return { thing, instance: instanceId, port: portId };
    const port = SPEAKER_OF[portId];
    return port ? { thing: SPEAKERS, port } : null;
  };

  const moved = project.patch.connections.filter(
      ({ from, to }) => going.has(from.instanceId) || going.has(to.instanceId),
    ),
    ops: DeskOp[] = [],
    brought: Tag[] = [];
  for (const cable of moved) {
    const from = endOf(cable.from),
      to = endOf(cable.to);
    if (!from || !to || (from.thing === SPEAKERS && to.thing === SPEAKERS)) return null;
    const there = cables.some(
      other =>
        (sameEnd(other.from, from) && sameEnd(other.to, to)) || (sameEnd(other.from, to) && sameEnd(other.to, from)),
    );
    if (there) continue;
    const id = newId();
    ops.push({
      connect: { cable: { id, from: named(from), to: named(to), color: cable.color, annotation: cable.annotation } },
    });
    brought.push(...onCable(tagsOfCable(project, cable.id), id));
  }
  // A monitor that was put into a row leaves its place first.
  const rack = (current: Project) => ids.reduce(removeModule, current),
    plugged = [...cables, ...ops.flatMap(({ connect }) => connect?.cable ?? [])];
  return {
    rack,
    ops: [...ops, ...bringTagsToDesk(rack(project), { cables: plugged, tags }, brought)],
  };
}
