import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRackName } from '../client/rackNames';
import { Choice, Icon, IconButton, ListRow, Logo } from '../design';
import type { BarThings } from '../desk/DeskBar';
import { FEEDBACK } from './addresses';
import type { Feature, View, Workbench } from './api';
import { Outside } from './Outside';
import { phoneOffer, type PhoneOffer } from './phoneOffer';
import { rackInBar } from './visiting';
import './phone.css';

/** The one bar of a phone: who this is, what is shown and what else there is to look at, and how it is shown. */
export function PhoneBar({
  workbench: { rack, shown, deskName, namedDesk, view, setView, camera },
  desk,
  features,
}: {
  workbench: Workbench;
  desk: BarThings;
  features: readonly Feature[];
}) {
  const examples = features.find(feature => feature.examples)?.examples,
    given = features.find(({ title }) => title)?.title,
    rackName = useRackName(rack?.id ?? ''),
    { title } = rackInBar({
      shown,
      title: given,
      rackName: rack ? rackName : (deskName ?? rackName),
      project: rack?.project,
    });
  const offer = phoneOffer({
    title: { ...title, about: given?.about },
    linked: !!shown?.visit,
    examples: examples?.items ?? [],
    desk,
    whole: () => camera({ to: 'desk' }),
  });
  const [listed, setListed] = useState(false),
    // A desk's name takes the place of the rack's only where it is seen whole.
    { probe, fits } = useFits(namedDesk),
    said = fits ? namedDesk! : offer.name,
    // On a desk with a name the word on a link is on that name, and a phone has one name to carry it.
    mark = shown?.visit ? given?.mark : offer.mark;
  // Which example is in view is said in the list, so they are asked for as the bar comes.
  useEffect(() => examples?.load(), []);
  useWholeDesk(desk, () => camera({ to: 'desk' }));
  return (
    <>
      <header className="phone-bar k-bar k-ui" data-covers="top" data-home>
        <Logo />
        <h1>
          {namedDesk !== null && (
            <span ref={probe} className="phone-bar__probe rack-name" aria-hidden="true">
              {namedDesk}
            </span>
          )}
          <button
            type="button"
            className="k-menu-trigger"
            aria-haspopup="dialog"
            aria-expanded={listed}
            onClick={() => setListed(!listed)}
          >
            {mark && <span className="rack-mark">{mark}</span>}
            <span className="rack-name">{said || 'Look at'}</span>
            <Icon name="down" size={16} />
          </button>
        </h1>
        <Choice<View>
          label="View"
          value={view}
          options={[
            { value: '2D', label: '2D' },
            { value: '3D', label: '3D' },
          ]}
          onChange={setView}
        />
      </header>
      {listed && (
        <PhoneList
          offer={{ ...offer, name: said, mark }}
          onExample={name => examples?.open(name)}
          onClose={() => setListed(false)}
        />
      )}
    </>
  );
}

/** The room the word on a link, the arrow and the space around them take beside a name in the bar. */
const BESIDE_NAME = 80;

/** Whether this name fits the bar in full, measured on a copy of it that is not seen. */
function useFits(name: string | null) {
  const probe = useRef<HTMLSpanElement>(null),
    [fits, setFits] = useState(false);
  useLayoutEffect(() => {
    const words = probe.current;
    if (!words) return setFits(false);
    const heading = words.parentElement!,
      measure = () => setFits(words.scrollWidth <= heading.clientWidth - BESIDE_NAME);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(heading);
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, [name]);
  return { probe, fits: fits && name !== null };
}

/**
 * Another desk that comes into view is seen whole: an upright window frames the rack at hand and cuts off the next. The
 * one the page opens with stays as it landed.
 */
function useWholeDesk({ racks, gear }: BarThings, frame: () => void) {
  const which = racks.map(({ id }) => id).join(),
    stands = [which, ...gear.map(({ id }) => id)].join(),
    opening = useRef(which),
    another = useRef(false);
  useEffect(() => {
    opening.current ||= which;
    another.current ||= which !== opening.current;
    // Its devices arrive after its racks, and each of them widens what there is to see.
    if (another.current && which) frame();
  }, [stands]);
}

/** What there is to look at: the examples, the places on this desk, and where one builds one's own. */
function PhoneList({
  offer: { name, mark, about, examples, places },
  onExample,
  onClose,
}: {
  offer: PhoneOffer;
  onExample(name: string): void;
  onClose(): void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current!.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, []);
  return (
    <>
      <div className="phone-scrim" onClick={onClose} />
      <section ref={panel} className="phone-list k-solid k-ui" role="dialog" aria-label="Look at" tabIndex={-1}>
        <header>
          {/* A name from a link may not fit the bar, and is said whole here. */}
          <h2 className="k-heading">{mark ? name : 'Look at'}</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        <div className="phone-list__body">
          {about && <p className="k-small">{about}</p>}
          <div className="phone-list__groups">
            {examples.length > 0 && (
              <section aria-label="Examples">
                <h3>Examples</h3>
                {examples.map(example => (
                  <ListRow
                    key={example.name}
                    title={example.title}
                    detail={example.detail}
                    on={example.shown}
                    onClick={() => {
                      onClose();
                      if (!example.shown) onExample(example.name);
                    }}
                  />
                ))}
              </section>
            )}
            {places.length > 0 && (
              <section aria-label="On this desk">
                <h3>On this desk</h3>
                {places.map(({ id, name, atHand, go }) => (
                  <ListRow
                    key={id}
                    title={name}
                    on={atHand}
                    onClick={() => {
                      onClose();
                      go();
                    }}
                  />
                ))}
              </section>
            )}
          </div>
          <p className="phone-list__own k-small">
            <span>To build your own, open Stellwerk on a laptop.</span>
            <Outside href={FEEDBACK}>Leave feedback</Outside>
          </p>
        </div>
      </section>
    </>
  );
}
