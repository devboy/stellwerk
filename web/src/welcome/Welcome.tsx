import { useEffect, useRef } from 'react';
import { keepNewRackInSight } from './inSight';
import { useClearOfCorner } from './useClearOfCorner';
import { useOpening } from './useSettled';
import { useWelcome } from './useWelcome';
import { WelcomeChoices, type WelcomeChoice } from './WelcomeChoices';
import './welcome.css';

declare const __APP_DESCRIPTION__: string;

/** What each choice leads to; looking around leads nowhere else. */
const WAYS: Record<WelcomeChoice, { action?: string; sheet?: string }> = {
  new: { action: 'planning.new' },
  import: { sheet: 'planning.import' },
  look: {},
};

type Props = {
  lookOnly: boolean;
  /** The sheet that is open; the card makes way for it. */ sheet: string | null;
  /** Something else than the own rack is in view. */ looking: boolean;
  /** Whether a new rack can be begun yet. */ ready: boolean;
  run(action: string): void;
  openSheet(sheet: string): void;
};

/** The card of a first visit, low over the picture. Only what it covers takes the pointer. */
export function Welcome({ lookOnly, sheet, looking, ready, run, openSheet }: Props) {
  const { open, answer } = useWelcome(lookOnly, sheet),
    opening = useOpening();
  if (!open || opening === 'opening' || !ready || sheet !== null || looking) return null;
  return (
    <Card
      waiting={opening === 'arriving'}
      onChoose={choice => {
        const { action, sheet } = WAYS[choice];
        answer();
        if (choice === 'look') keepNewRackInSight();
        if (action) run(action);
        if (sheet) openSheet(sheet);
      }}
    />
  );
}

/** While the flight is under way the card is in its place unseen, so that the view lands clear of it. */
function Card({ waiting, onChoose }: { waiting: boolean; onChoose(choice: WelcomeChoice): void }) {
  useEffect(() => {
    if (waiting) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onChoose('look');
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [waiting, onChoose]);
  const card = useRef<HTMLElement>(null),
    alone = useClearOfCorner(card);
  return (
    <aside
      ref={card}
      className="welcome k-solid k-ui"
      aria-label="Welcome"
      data-covers="bottom"
      data-passing
      data-alone={alone || undefined}
      data-waiting={waiting || undefined}
    >
      <p>{__APP_DESCRIPTION__}.</p>
      {/* Anew once it is seen: the first choice takes the keyboard then. */}
      <WelcomeChoices key={String(waiting)} onChoose={onChoose} />
    </aside>
  );
}
