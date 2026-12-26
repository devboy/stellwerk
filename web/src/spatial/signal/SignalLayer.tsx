import { useEffect, useRef } from 'react';
import { HintLine, Keys, ObjectLabel, Swatch } from '../../design';
import type { Project } from '../../generated/contracts';
import { cablesWithAll } from '../../model/tags';
import { createNames } from '../../model/names';
import type { Narrowing } from '../../workbench/api';
import type { SignalPort } from '../../rack3d/view/specialViews';
import { wheelTravel } from '../../views/wheelTravel';
import { cablesOfKind, legendKinds } from './kindCables';
import { KindSample } from './KindSample';
import { shortName } from './shortName';
import type { SignalGraph } from './signalGraph';
import { KINDS, type SignalKind } from './signalKinds';
import type { StreamTag } from './streamTags';
import './signal.css';

export type SignalLayerProps = {
  project: Project;
  graph: SignalGraph;
  /** The rack a module stands in, where that isn't the rack at hand. */
  rackOf(instanceId: string): string | undefined;
  tags: readonly StreamTag[];
  /** The tags whose cables are shown. */
  chosen: readonly string[];
  /** The kind of signal whose cables are shown. */
  kind: Narrowing | null;
  animated: boolean;
  /** The cable that is being followed. */
  followed: string | null;
  /** The cables that stand out, or null for all. */
  forward: ReadonlySet<string> | null;
  signal: SignalPort | null;
  hints: readonly { id: string; keys: readonly string[]; label: string; run(): void }[];
  onToggle(tagId: string): void;
  onToggleKind(kind: SignalKind): void;
  onClose(): void;
};

/** What keeps clear of the bar at the top, and how much further a name goes before it moves over its module. */
const TOP_PX = 60,
  RATHER_BELOW_PX = 48,
  EDGE_PX = 4;

type Box = { left: number; right: number; top: number; bottom: number };

/**
 * No name over another. Each stands right under its module or right over it, whichever is free with less moving, and
 * further away only where both are taken. `floor` is where the bars at the bottom begin.
 */
function standApart(
  names: readonly { element: HTMLElement; x: number; y: number; above: number }[],
  floor: number,
  wide: number,
) {
  const taken: Box[] = [];
  for (const { element, x, y, above } of [...names].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const label = element.firstElementChild as HTMLElement,
      { offsetWidth: width, offsetHeight: height } = label,
      // A name of a module in sight stays whole in the window; one outside it goes out with its module.
      left = x > 0 && x < wide ? Math.max(EDGE_PX, Math.min(wide - width - EDGE_PX, x - width / 2)) : x - width / 2;
    /** The first free place from `top` on, going down or up. */
    const free = (top: number, way: 1 | -1) => {
      for (
        let other;
        (other = taken.find(
          box => left < box.right && left + width > box.left && top < box.bottom && top + height > box.top,
        ));
      )
        top = way > 0 ? other.bottom + 2 : other.top - height - 2;
      return top;
    };
    const under = free(y, 1),
      over = free(above - height, -1);
    const out = (top: number) => (top < TOP_PX || top + height > floor ? floor : 0);
    const top = under - y + out(under) <= above - height - over + RATHER_BELOW_PX + out(over) ? under : over;
    taken.push({ left, right: left + width, top, bottom: top + height });
    element.style.transform = `translate(${Math.round(left + width / 2)}px, ${Math.round(top)}px)`;
  }
}

/** The words of the signal world: names under the modules, the kinds of signal, the tags, and what can be done. */
export function SignalLayer({
  project,
  graph,
  rackOf,
  tags,
  chosen,
  kind,
  animated,
  followed,
  forward,
  signal,
  hints,
  onToggle,
  onToggleKind,
  onClose,
}: SignalLayerProps) {
  const labels = useRef(new Map<string, HTMLDivElement>()),
    bar = useRef<HTMLDivElement>(null),
    names = createNames(project);
  useEffect(
    () =>
      signal?.followNames(at => {
        const shown: Parameters<typeof standApart>[0][number][] = [];
        for (const [id, element] of labels.current) {
          const place = at(id);
          element.style.visibility = place ? 'visible' : 'hidden';
          if (place) shown.push({ element, ...place });
        }
        standApart(shown, bar.current!.offsetTop, bar.current!.parentElement!.clientWidth);
      }),
    [signal],
  );
  const reached =
    forward &&
    new Set(
      graph.streams
        .filter(({ cableId }) => forward.has(cableId))
        .flatMap(({ source, destination }) => [source.instanceId, destination.instanceId]),
    );
  const stream = graph.streams.find(({ cableId }) => cableId === followed);
  const lead = stream && (
    <span className="signal-followed" role="status">
      <KindSample
        kind={stream.kind}
        color={project.patch.connections.find(({ id }) => id === followed)?.color}
        moving={animated}
      />
      <strong>{names.module(stream.source.instanceId)}</strong> {names.jack(stream.source)}{' '}
      <i aria-label={stream.certain ? 'to' : 'and'}>{stream.certain ? '→' : '–'}</i>{' '}
      <strong>{names.module(stream.destination.instanceId)}</strong> {names.jack(stream.destination)}
    </span>
  );

  /** Whether any cable is left with these tags and of this kind. */
  const leaves = (tagIds: readonly string[], cables: ReadonlySet<string> | undefined) => {
    const tagged = cablesWithAll(project, tagIds);
    return !tagged || !cables ? !!(tagged ?? cables)?.size : [...tagged].some(id => cables.has(id));
  };

  return (
    <div className="signal-layer">
      {graph.moduleIds.map(id => (
        <div
          key={id}
          className="signal-name"
          data-faint={(reached && !reached.has(id)) || undefined}
          ref={element => {
            if (element) labels.current.set(id, element);
            else labels.current.delete(id);
          }}
        >
          <ObjectLabel title={shortName(names.module(id))} detail={rackOf(id)} />
        </div>
      ))}
      <div ref={bar} className="signal-choices k-bar k-ui">
        <p className="signal-heading" aria-hidden="true">
          Signal
        </p>
        <ul className="signal-kinds" aria-label="Kinds of signal">
          {legendKinds(graph).map(group => (
            <li key={group}>
              <button
                type="button"
                aria-pressed={kind?.id === group}
                disabled={kind?.id !== group && !leaves(chosen, cablesOfKind(graph, group))}
                data-faint={(kind && kind.id !== group) || undefined}
                onClick={() => onToggleKind(group)}
              >
                <KindSample kind={group} width={44} moving={animated} />
                <span>{KINDS[group].name}</span>
              </button>
            </li>
          ))}
        </ul>
        {tags.length > 0 && (
          <>
            <p className="signal-heading" aria-hidden="true">
              Tags
            </p>
            {/* A mouse wheel turns up and down only, and the tags run sideways. */}
            <ul
              className="signal-tags"
              aria-label="Tags"
              onWheel={event => {
                event.currentTarget.scrollLeft += wheelTravel(event.nativeEvent).y;
              }}
            >
              {tags.map(({ id, label, color }, index) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-pressed={chosen.includes(id)}
                    disabled={!chosen.includes(id) && !leaves([...chosen, id], kind?.cables)}
                    data-faint={(chosen.length > 0 && !chosen.includes(id)) || undefined}
                    onClick={() => onToggle(id)}
                  >
                    <Swatch color={color} name="" />
                    <span>{label}</span>
                    {index < 9 && <Keys names={[String(index + 1)]} />}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="hint-place" onMouseDown={event => event.preventDefault()}>
        <HintLine onBack={onClose} lead={lead} hints={hints} />
      </div>
    </div>
  );
}
