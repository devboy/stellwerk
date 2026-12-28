import { useEffect, useLayoutEffect, useRef } from 'react';
import { HintLine, Keys, ObjectLabel, Swatch } from '../../design';
import type { Project } from '../../generated/contracts';
import { cablesWithAll } from '../../model/tags';
import { createNames } from '../../model/names';
import type { Narrowing } from '../../workbench/api';
import type { SignalPort } from '../../rack3d/view/specialViews';
import { cablesOfKind, legendKinds } from './kindCables';
import { KindSample } from './KindSample';
import { layNames } from './nameLayout';
import { shortName } from './shortName';
import { reachedBy, type SignalGraph } from './signalGraph';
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

/** Puts the names that are to be seen where `layNames` has them. */
function standApart(
  names: readonly { element: HTMLElement; x: number; y: number; above: number; weight: number }[],
  floor: number,
  wide: number,
) {
  const places = layNames(
    names.map(({ element, ...name }) => {
      const label = element.firstElementChild as HTMLElement;
      return { ...name, width: label.offsetWidth, height: label.offsetHeight };
    }),
    floor,
    wide,
  );
  names.forEach(({ element }, index) => {
    const place = places[index],
      width = (element.firstElementChild as HTMLElement).offsetWidth;
    element.style.visibility = place ? 'visible' : 'hidden';
    if (place)
      element.style.transform = `translate(${Math.round(place.left + width / 2)}px, ${Math.round(place.top)}px)`;
  });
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
    names = createNames(project),
    /** A module with more cables, and one the signal is followed through, keeps its name longest. */
    weights = useRef(new Map<string, number>());
  weights.current = new Map();
  for (const { cableId, source, destination } of graph.streams)
    for (const { instanceId } of [source, destination])
      weights.current.set(instanceId, (weights.current.get(instanceId) ?? 0) + (cableId === followed ? 1000 : 1));
  useEffect(
    () =>
      signal?.followNames(at => {
        const shown: Parameters<typeof standApart>[0][number][] = [];
        for (const [id, element] of labels.current) {
          const place = at(id);
          if (place) shown.push({ element, ...place, weight: weights.current.get(id) ?? 0 });
          else element.style.visibility = 'hidden';
        }
        standApart(shown, bar.current!.offsetTop, bar.current!.parentElement!.clientWidth);
      }),
    [signal],
  );
  // The modules keep clear of the bar at whatever height it has. The line saying what is shown comes and goes with a
  // tag, which must move nothing, so it doesn't count.
  useLayoutEffect(() => {
    const element = bar.current!;
    const observer = new ResizeObserver(() => {
      const passing = element.querySelector<HTMLElement>('[data-flow-showing]')!.offsetHeight;
      signal?.keepClear(element.parentElement!.clientHeight - element.offsetTop - passing, animated);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [signal, animated]);
  const reached = reachedBy(graph, forward);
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
          // The heading goes along where a narrow window takes the tags onto the next line.
          <div className="signal-group">
            <p className="signal-heading" aria-hidden="true">
              Tags
            </p>
            <ul
              className="signal-tags"
              aria-label="Tags"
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
          </div>
        )}
        <div data-flow-showing />
      </div>
      <div className="hint-place" onMouseDown={event => event.preventDefault()}>
        <HintLine onBack={onClose} lead={lead} hints={hints} />
      </div>
    </div>
  );
}
