import type { CableEmphasis } from '../views/cableEmphasis';
import { useMemo } from 'react';
import type { DeskCableView, DeskScene } from '../views/desk';
import type { Bounds } from './camera';
import type { JoinedDesk } from './board';
import { own, RackCables } from './cables';
import { cableEnds, isLoose, type CableEnds } from './looseEnds';

const SAG_MM = 24;

type Props = {
  desk: DeskScene;
  joined: JoinedDesk;
  things: ReadonlyMap<string, Bounds>;
  /** Whether cables are drawn at rest. */
  shown: boolean;
  /** Which cables stand out; the others step back with those of the rack. */
  lit: CableEmphasis['lit'];
};

/** The cables between things. */
export function DeskWiring({ desk, joined, things, shown, lit }: Props) {
  const { project, modules, endpoint } = joined;
  const held = desk.cableInHand?.cable;
  const { wired, loose } = useMemo(() => {
    const cables = desk.cables.filter(({ id }) => id !== held && (shown || id === desk.selectedCable));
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
  const emphasis = useMemo(() => ({ lit, shown: null }), [lit]);
  return (
    <g data-desk-cables="" className="rack2d-cables">
      <RackCables project={wired} modules={modules} emphasis={emphasis} selected={selected} marked={[]} hand={null} />
      {loose.map((cable, nth) => {
        const ends = cableEnds(cable, joined, things, nth);
        return ends && <LooseCable key={cable.id} cable={cable} ends={ends} selected={selected.has(cable.id)} />;
      })}
    </g>
  );
}

/** A cable that lost a jack: from the end that is still in, to a plug that lies beside the thing. */
function LooseCable({ cable, ends, selected }: { cable: DeskCableView; ends: CableEnds; selected: boolean }) {
  const [from, to] = ends;
  const path = `M${from.at.x} ${from.at.y} Q${(from.at.x + to.at.x) / 2} ${Math.max(from.at.y, to.at.y) + SAG_MM} ${to.at.x} ${to.at.y}`;
  return (
    <g
      className={`rack2d-cable-wrap rack2d-loose${selected ? ' selected' : ''}`}
      style={own(cable.color)}
      data-testid={`desk-loose-${cable.id}`}
      data-connection-id={cable.id}
    >
      <title>{`Loose: was ${[cable.from, cable.to].flatMap(end => end.was ?? []).join(', ')}`}</title>
      <path d={path} className="rack2d-cable-reach" />
      <path d={path} className="rack2d-cable-edge" />
      <path d={path} className="rack2d-cable" />
      {[from, to].map(
        (end, index) =>
          end.loose && (
            // A plug like any other, so that a click takes it up again.
            <circle
              key={index}
              cx={end.at.x}
              cy={end.at.y}
              r="6"
              className="rack2d-loose-plug"
              data-plug=""
              data-cable-id={cable.id}
              data-side={index ? 'to' : 'from'}
              data-jack-instance=""
              data-jack-port=""
            />
          ),
      )}
    </g>
  );
}
