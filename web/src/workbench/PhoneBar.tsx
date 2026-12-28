import { useEffect, useRef, useState } from 'react';
import { useRackName } from '../client/rackNames';
import { Choice, Icon, IconButton, ListRow, Logo } from '../design';
import type { BarThings } from '../desk/DeskBar';
import type { Feature, View, Workbench } from './api';
import { phoneOffer, type PhoneOffer } from './phoneOffer';
import { rackInBar } from './visiting';
import './phone.css';

/** The one bar of a phone: who this is, what is shown and what else there is to look at, and how it is shown. */
export function PhoneBar({
  workbench: { rack, shown, deskName, view, setView, camera },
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
  const [listed, setListed] = useState(false);
  // Which example is in view is said in the list, so they are asked for as the bar comes.
  useEffect(() => examples?.load(), []);
  useWholeDesk(desk, () => camera({ to: 'desk' }));
  return (
    <>
      <header className="phone-bar k-bar k-ui" data-covers="top" data-home>
        <Logo />
        <h1>
          <button
            type="button"
            className="k-menu-trigger"
            aria-haspopup="dialog"
            aria-expanded={listed}
            onClick={() => setListed(!listed)}
          >
            {offer.mark && <span className="rack-mark">{offer.mark}</span>}
            <span className="rack-name">{offer.name || 'Look at'}</span>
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
      {listed && <PhoneList offer={offer} onExample={name => examples?.open(name)} onClose={() => setListed(false)} />}
    </>
  );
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
          <p className="phone-list__own k-small">To build your own, open Stellwerk on a laptop.</p>
        </div>
      </section>
    </>
  );
}
