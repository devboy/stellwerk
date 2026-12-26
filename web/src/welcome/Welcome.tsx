import { WelcomeCard, type WelcomeLayout } from './WelcomeCard';
import type { WelcomeChoice } from './WelcomeChoices';
import { useSettled } from './useSettled';
import { useWelcome } from './useWelcome';

/** Which variant to show, while the owner is choosing. */
export const LAYOUT = (new URLSearchParams(window.location.search).get('welcome') ?? 'a') as WelcomeLayout;

/** What each choice leads to; looking around leads nowhere else. */
const WAYS: Record<WelcomeChoice, { action?: string; sheet?: string }> = {
  new: { action: 'planning.new' },
  import: { sheet: 'planning.import' },
  look: {},
};

export function Welcome({
  lookOnly,
  turnedAway,
  run,
  openSheet,
}: {
  lookOnly: boolean;
  /** The user is busy with something else already. */ turnedAway: boolean;
  run(action: string): void;
  openSheet(sheet: string): void;
}) {
  const welcome = useWelcome(lookOnly, turnedAway),
    settled = useSettled();
  if (!welcome.open || (!settled && LAYOUT !== 'c')) return null;
  return (
    <WelcomeCard
      layout={LAYOUT}
      onChoose={choice => {
        const { action, sheet } = WAYS[choice];
        welcome.answer();
        if (action) run(action);
        if (sheet) openSheet(sheet);
      }}
    />
  );
}
