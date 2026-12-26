import { useEffect } from 'react';
import { WelcomeChoices, type WelcomeChoice } from './WelcomeChoices';
import './welcome.css';

/** Where the card stands. Only one of these will stay once chosen. */
export type WelcomeLayout = 'a' | 'b' | 'c';

declare const __APP_DESCRIPTION__: string;

export function WelcomeCard({ layout, onChoose }: { layout: WelcomeLayout; onChoose(choice: WelcomeChoice): void }) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onChoose('look');
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [onChoose]);
  return (
    <aside className={`welcome welcome--${layout} k-solid k-ui`} aria-label="Welcome">
      {/* The start screen already says it. */}
      {layout !== 'c' && <p>{__APP_DESCRIPTION__}.</p>}
      <WelcomeChoices onChoose={onChoose} />
    </aside>
  );
}
