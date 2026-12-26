import { useMemo } from 'react';
import { unscoped } from '../model/desk/ends.ts';
import type { DeskCableView, DeskScene } from '../views/desk';
import type { Bounds } from './camera';
import type { JoinedDesk } from './board';
import { RackCables } from './cables';
import { jackFinder } from './plugs';

const RING_MM = 5;
/** How far a loose end lies below the thing its jack was on. */
const LOOSE_MM = 24;
const ALL_CABLES = { lit: null, shown: null };

type Props = {
  desk: DeskScene;
  joined: JoinedDesk;
  things: ReadonlyMap<string, Bounds>;
  /** Whether cables are drawn at rest. */
  shown: boolean;
};

/** The cables between things, and the rings around the jacks a cable in hand could go into. */
export function DeskWiring({ desk, joined, things, shown }: Props) {
  const { project, modules, endpoint } = joined;
  const held = desk.cableInHand?.cable;
  const { wired, loose } = useMemo(() => {
    const cables = desk.cables.filter(({ id }) => id !== held && (shown || id === desk.selectedCable));
    const isLoose = ({ loose: { from, to } }: DeskCableView) => from || to;
    return {
      wired: {
        ...project,
        patch: {
          paths: [],
          connections: cables
            .filter(cable => !isLoose(cable))
            .map(({ id, from, to, color, annotation }) => ({
              id,
              from: endpoint(from),
              to: endpoint(to),
              color,
              annotation,
            })),
        },
      },
      loose: cables.filter(isLoose),
    };
  }, [desk.cables, desk.selectedCable, held, shown, joined]);
  const selected = useMemo(() => new Set(desk.selectedCable ? [desk.selectedCable] : []), [desk.selectedCable]);
  return (
    <g data-desk-cables="" className="rack2d-cables">
      <RackCables project={wired} modules={modules} emphasis={ALL_CABLES} selected={selected} marked={[]} hand={null} />
      {loose.map(cable => (
        <LooseCable key={cable.id} cable={cable} joined={joined} things={things} selected={selected.has(cable.id)} />
      ))}
      {desk.cableInHand && <DeskRings desk={desk} joined={joined} />}
    </g>
  );
}

/** A cable that lost a jack: from the end that is still in, to a plug that lies beside the thing. */
function LooseCable({
  cable,
  joined: { project, modules, endpoint },
  things,
  selected,
}: {
  cable: DeskCableView;
  joined: JoinedDesk;
  things: ReadonlyMap<string, Bounds>;
  selected: boolean;
}) {
  const find = jackFinder(project, modules);
  const ends = (['from', 'to'] as const).map(side => {
    const bounds = things.get(cable[side].thing);
    const jack = cable.loose[side] ? null : find(endpoint(cable[side]));
    if (jack) return { at: jack.at, loose: false };
    return bounds
      ? { at: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height + LOOSE_MM }, loose: true }
      : null;
  });
  const [from, to] = ends;
  if (!from || !to) return null;
  const path = `M${from.at.x} ${from.at.y} Q${(from.at.x + to.at.x) / 2} ${Math.max(from.at.y, to.at.y) + LOOSE_MM} ${to.at.x} ${to.at.y}`;
  return (
    <g
      className={`rack2d-cable-wrap rack2d-loose${selected ? ' selected' : ''}`}
      style={{ ['--own' as string]: cable.color || '#e3a85c', ['--cable' as string]: 'var(--own)' }}
      data-testid={`desk-loose-${cable.id}`}
      data-connection-id={cable.id}
    >
      <title>{`Loose: was ${[cable.from, cable.to].flatMap(end => end.was ?? []).join(', ')}`}</title>
      <path d={path} className="rack2d-cable-reach" />
      <path d={path} className="rack2d-cable-edge" />
      <path d={path} className="rack2d-cable" />
      {[from, to].map(
        (end, index) =>
          end.loose && <circle key={index} cx={end.at.x} cy={end.at.y} r="4" className="rack2d-loose-plug" />,
      )}
    </g>
  );
}

function DeskRings({ desk, joined: { project, modules } }: { desk: DeskScene; joined: JoinedDesk }) {
  const rings = useMemo(
    () => ringPaths(desk, project, modules),
    [project, modules, desk.cableInHand?.plugged, desk.cableInHand?.cable],
  );
  return <path d={rings} className="rack2d-inviting" aria-hidden="true" />;
}

function ringPaths(desk: DeskScene, project: JoinedDesk['project'], modules: JoinedDesk['modules']) {
  const find = jackFinder(project, modules),
    // The rack at hand rings its own while its own hand holds the cable.
    ownRings = desk.cableInHand!.plugged?.thing === desk.atHand;
  const rings = project.instances.flatMap(({ id, definitionId }) => {
    const { thing: other, own } = unscoped(id),
      thing = other ?? desk.atHand,
      rack = desk.things.find(({ id }) => id === thing)?.kind === 'rack';
    if (!other && ownRings) return [];
    const definition = project.definitions.find(definition => definition.id === definitionId);
    return (definition?.ports ?? []).flatMap(({ id: port }) => {
      const end = { thing, instance: rack ? own : undefined, port };
      const place = desk.invites(end) && find({ instanceId: id, portId: port });
      if (!place) return [];
      const { at, scale } = place,
        radius = RING_MM * scale;
      return `M${at.x - radius} ${at.y}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0`;
    });
  });
  return rings.join('');
}
