import { memo, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Patched } from '../model/patched.ts';
import { STEPPED_BACK } from '../design/scene';
import type { CableEmphasis } from '../views/cableEmphasis';
import type { CableInHand } from '../model/cableInHand';
import { joinedOutputs } from '../model/stacks';
import type { Bounds } from './camera';
import { indexProject } from '../model/projectIndex';
import { rimStyle } from '../model/cableColor';
import { hangingPath, pluggedCables, type PluggedCable, type PlugPlace } from './plugs';

const DEFAULT_COLOUR = '#e3a85c';
/** From this many plugs on, a number says more than the layers. */
const COUNTED_FROM = 3;

/** `--own` is the colour of the cable, `--cable` the one it is seen in. */
export const own = (colour: string | undefined) =>
  ({ '--own': colour || DEFAULT_COLOUR, '--cable': 'var(--own)', ...rimStyle(colour) }) as CSSProperties;

/**
 * The cables that have stepped back, seen through as one layer: where they cross they are no denser than one of them.
 * With `away` false it lets them come back.
 */
function SteppedBack({ away, solid, children }: { away: boolean; solid: number; children: ReactNode }) {
  return (
    <g
      className="rack2d-stepped-back"
      data-away={away || undefined}
      style={{ opacity: away ? solid : 1, '--kept': `${STEPPED_BACK.light * 100}%` } as CSSProperties}
    >
      {children}
    </g>
  );
}

function CableLine({ cable, from, to, faded, selected }: PluggedCable & { faded: boolean; selected: boolean }) {
  const path = hangingPath(from, to);
  return (
    <g
      className={`rack2d-cable-wrap${from.pin && to.pin ? ' rack2d-clip-lead' : ''}${selected ? ' selected' : ''}`}
      style={own(cable.color)}
      data-testid={`rack-cable-${cable.id}`}
      data-connection-id={cable.id}
      data-highlighted={!faded}
      data-from-instance={cable.from.instanceId}
      data-from-port={cable.from.portId}
      data-to-instance={cable.to.instanceId}
      data-to-port={cable.to.portId}
    >
      <path d={path} className="rack2d-cable-reach" />
      <path d={path} className="rack2d-cable-shadow" transform="translate(.7 1.3)" />
      <path d={path} className="rack2d-cable-edge" />
      <path d={path} className="rack2d-cable" />
    </g>
  );
}

/** What a click on this end means. */
const identityOf = (plug: PlugPlace) => ({
  'data-plug': '',
  'data-cable-id': plug.cable.id,
  'data-side': plug.side,
  'data-jack-instance': plug.endpoint.instanceId,
  'data-jack-port': plug.endpoint.portId,
});

/** How long a clip is drawn that bites nothing. */
const LOOSE_CLIP_MM = 5.5;

/** A crocodile clip from above: its jaws on the pin, its sleeve in the colour of the lead, which leaves it at `at`. */
export function Clip({
  at,
  pin = { x: at.x, y: at.y - LOOSE_CLIP_MM },
  colour,
  plug,
}: Pick<PlugPlace, 'at' | 'pin'> & { colour: string; plug?: PlugPlace }) {
  const long = Math.hypot(at.x - pin.x, at.y - pin.y),
    turn = (Math.atan2(at.y - pin.y, at.x - pin.x) * 180) / Math.PI;
  return (
    <g
      {...(plug && identityOf(plug))}
      className="rack2d-plug rack2d-clip"
      style={own(colour)}
      transform={`translate(${pin.x} ${pin.y}) rotate(${turn})`}
    >
      <path className="rack2d-clip-jaws" d={`M-.4 -.5L${long * 0.5} -1.2M-.4 .5L${long * 0.5} 1.2`} />
      <rect x={long * 0.36} y="-1.35" width={long * 0.66} height="2.7" rx="1.1" className="rack2d-plug-body" />
    </g>
  );
}

/** A plug from above. One with another plug on it shows the socket on its back that the other sits in. */
export function Plug({
  at,
  radius,
  level,
  count,
  colour,
  plug,
}: Pick<PlugPlace, 'at' | 'radius' | 'level' | 'count'> & {
  colour: string;
  /** What a click on it means; a plug in the user's hand has none. */ plug?: PlugPlace;
}) {
  const identity = plug && identityOf(plug);
  const top = level === count - 1;
  return (
    <g
      {...identity}
      className={`rack2d-plug${top ? '' : ' stackable'}`}
      style={own(colour)}
      transform={`translate(${at.x} ${at.y})`}
    >
      {level > 0 && <circle r={radius} cx="-.5" cy=".8" className="rack2d-plug-shadow" />}
      <circle r={radius} className="rack2d-plug-body" />
      {top ? (
        <circle r={radius * 0.36} className="rack2d-plug-core" />
      ) : (
        <>
          <circle r={radius * 0.55} className="rack2d-plug-socket" />
          <circle r={radius * 0.3} className="rack2d-plug-core" />
        </>
      )}
      {top && count >= COUNTED_FROM && (
        <g className="rack2d-plug-count" transform={`translate(${radius * 1.15} ${-radius * 1.15})`}>
          <circle r="2.3" />
          <text dy="1.1">{count}</text>
        </g>
      )}
    </g>
  );
}

/** The bottom plugs of those input stacks through which two outputs are joined. */
function joinedInputs(project: Patched, cables: readonly PluggedCable[]): PlugPlace[] {
  const joined = joinedOutputs(project),
    { definitionOf } = indexProject(project);
  const isInput = ({ instanceId, portId }: PlugPlace['endpoint']) =>
    definitionOf(instanceId)?.ports.find(port => port.id === portId)?.direction !== 'out';
  return cables
    .flatMap(({ from, to }) => [from, to])
    .filter(plug => plug.level === 0 && plug.count > 1 && isInput(plug.endpoint) && joined(plug.endpoint));
}

type Props = {
  project: Patched;
  modules: ReadonlyMap<string, Bounds>;
  emphasis: CableEmphasis;
  selected: ReadonlySet<string>;
  marked: readonly string[];
  hand: CableInHand | null;
};

/** The lines first and all plugs above them, so that no cable hides a stack. */
export const RackCables = memo(function RackCables({
  project,
  modules,
  emphasis: { lit: highlighted, shown },
  selected,
  marked,
  hand,
}: Props) {
  const cables = useMemo(
    () => pluggedCables(project, modules, hand).filter(({ cable }) => !shown || shown.has(cable.id)),
    [project, modules, hand, shown],
  );
  const joined = useMemo(() => joinedInputs(project, cables), [project, cables]);
  const plugs = useMemo(() => cables.flatMap(({ from, to }) => [from, to]).sort((a, b) => a.level - b.level), [cables]);
  const faded = (id: string) => highlighted !== null && !highlighted.has(id);
  // Those that last stepped back stay together, so that they come back as calmly as they went.
  const [last, keep] = useState(highlighted);
  if (highlighted && highlighted !== last) keep(highlighted);
  const behind = (id: string) => last !== null && !last.has(id);
  const line = (cable: PluggedCable) => (
    <CableLine
      key={cable.cable.id}
      {...cable}
      faded={faded(cable.cable.id)}
      selected={selected.has(cable.cable.id) || marked.includes(cable.cable.id)}
    />
  );
  const plugOf = (plug: PlugPlace) => {
    const End = plug.pin ? Clip : Plug;
    return (
      <End key={`${plug.cable.id}-${plug.side}`} {...plug} plug={plug} colour={plug.cable.color || DEFAULT_COLOUR} />
    );
  };
  return (
    <g className="rack2d-cables" role="group" aria-label="Patch cables">
      <SteppedBack away={highlighted !== null} solid={STEPPED_BACK.sheath}>
        {cables.filter(({ cable }) => behind(cable.id)).map(line)}
      </SteppedBack>
      {cables.filter(({ cable }) => !behind(cable.id)).map(line)}
      {joined.map(({ at, radius, cable }) => (
        <circle key={cable.id} cx={at.x} cy={at.y} r={radius + 1.1} className="rack2d-joined" />
      ))}
      <SteppedBack away={highlighted !== null} solid={STEPPED_BACK.plug}>
        {plugs.filter(({ cable }) => behind(cable.id)).map(plugOf)}
      </SteppedBack>
      {plugs.filter(({ cable }) => !behind(cable.id)).map(plugOf)}
    </g>
  );
});
