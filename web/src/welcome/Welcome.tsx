import { useEffect } from 'react';
import { keepNewRackInSight } from './inSight';
import { useSettled } from './useSettled';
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
    settled = useSettled();
  if (!open || !settled || !ready || sheet !== null || looking) return null;
  return (
    <Card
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

function Card({ onChoose }: { onChoose(choice: WelcomeChoice): void }) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onChoose('look');
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [onChoose]);
  return (
    <aside className="welcome k-solid k-ui" aria-label="Welcome">
      <p>{__APP_DESCRIPTION__}.</p>
      <WelcomeChoices onChoose={onChoose} />
    </aside>
  );
}
