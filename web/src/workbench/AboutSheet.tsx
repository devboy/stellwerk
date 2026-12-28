import { Button, Sheet } from '../design';
import { showWelcomeAgain } from '../welcome/useWelcome';
import { FEEDBACK, FOR_MAKERS, REPOSITORY } from './addresses';
import { Outside } from './Outside';

declare const __APP_DESCRIPTION__: string, __APP_VERSION__: string, __APP_COMMIT__: string;

const SOURCE = __APP_COMMIT__ ? `${REPOSITORY}/tree/${__APP_COMMIT__}` : REPOSITORY;

/** What this is, and where its source and the licences are. */
export function AboutSheet({ onClose }: { onClose(): void }) {
  return (
    <Sheet
      title="Stellwerk"
      detail={`Version ${__APP_VERSION__}${__APP_COMMIT__ && ` · ${__APP_COMMIT__}`}`}
      onClose={onClose}
    >
      <div className="about-sheet">
        <p>{__APP_DESCRIPTION__}.</p>
        <p>
          <Outside href={SOURCE}>Source code</Outside> ·{' '}
          <Outside href={`${import.meta.env.BASE_URL}licences.txt`}>Licences</Outside> ·{' '}
          <Outside href={FEEDBACK}>Leave feedback</Outside>
        </p>
        <p>
          <Button
            onClick={() => {
              showWelcomeAgain();
              onClose();
            }}
          >
            Show the welcome again
          </Button>
        </p>
        <p className="k-small">
          Product and company names belong to their owners. No maker endorses Stellwerk.{' '}
          <Outside href={FOR_MAKERS}>For makers</Outside>
        </p>
      </div>
    </Sheet>
  );
}
